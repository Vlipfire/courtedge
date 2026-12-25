import { rosterFor } from '../pendingMoves';
import {
  OFF_NIGHT_MAX_GAMES,
  PERCENTAGE_STAT_COMPONENTS,
  SLOT_MAP,
} from '../constants';
import type {
  CategoryProjection,
  DailyLineupOptimization,
  DailyProjectionPoint,
  MarginHistogramBucket,
  MatchupSimulationInput,
  MatchupSimulationResult,
  NormalizedLeagueData,
  NormalizedPlayer,
  ScheduledRosterMove,
  SlotAssignment,
  StatLine,
} from '../types';
import { getEffectivePlayProb, optimizeDailyLineup } from './lineupEngine';
import { getGameMatchupFactor } from './nbaMatchupFactors';
import {
  formatScoringPeriodDate,
  playerHasUnplayedGameOnDay,
} from './scheduleUtils';
import { computeFantasyPoints, getPlayerValue } from './valuationEngine';

/**
 * Computes the effective roster on a specific scoringPeriodId after applying
 * all chronologically ordered scheduled Add/Drop moves with effectiveSp <= sp.
 */
export function getRosterForScoringPeriod(
  baseRoster: NormalizedPlayer[],
  allFreeAgents: NormalizedPlayer[],
  sp: number,
  scheduledMoves?: ScheduledRosterMove[]
): NormalizedPlayer[] {
  let roster = [...baseRoster];
  if (!scheduledMoves || scheduledMoves.length === 0) return roster;

  const sorted = [...scheduledMoves]
    .filter((m) => m.effectiveSp <= sp)
    .sort((a, b) => a.effectiveSp - b.effectiveSp);

  for (const move of sorted) {
    roster = roster.filter((p) => p.id !== move.dropPlayerId);
    if (!roster.some((p) => p.id === move.addPlayerId)) {
      const added =
        allFreeAgents.find((p) => p.id === move.addPlayerId) ??
        baseRoster.find((p) => p.id === move.addPlayerId);
      if (added) {
        roster.push({ ...added, lineupSlotId: 12 });
      }
    }
  }
  return roster;
}

// Deterministic Mulberry32 PRNG for reproducible Monte Carlo simulations
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number, mean: number, stdDev: number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * stdDev;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(sorted.length * p)));
  return Number(sorted[idx].toFixed(1));
}

function buildMarginHistogram(
  margins: number[],
  isPoints: boolean
): MarginHistogramBucket[] {
  if (margins.length === 0) return [];
  const total = margins.length;
  if (!isPoints) {
    // Category win margins (-9..+9)
    const buckets: MarginHistogramBucket[] = [];
    for (let m = -9; m <= 9; m++) {
      const count = margins.filter((x) => Math.round(x) === m).length;
      if (count === 0) continue;
      buckets.push({
        bucketLabel: m > 0 ? `+${m}` : `${m}`,
        minMargin: m,
        maxMargin: m,
        count,
        pct: Number(((count / total) * 100).toFixed(1)),
        isWin: m > 0,
      });
    }
    return buckets;
  }

  // Points margin buckets centered symmetrically around 0 (e.g. step 35 or 50 FP)
  const sorted = [...margins].sort((a, b) => a - b);
  const p02 = sorted[Math.floor(total * 0.02)] ?? -200;
  const p98 = sorted[Math.floor(total * 0.98)] ?? 200;
  const maxAbs = Math.max(120, Math.ceil(Math.max(Math.abs(p02), Math.abs(p98)) / 50) * 50);
  const halfBins = 7;
  const step = Math.max(25, Math.round(maxAbs / halfBins / 5) * 5);

  const buckets: MarginHistogramBucket[] = [];
  for (let b = -halfBins; b < halfBins; b++) {
    const lo = b * step;
    const hi = (b + 1) * step;
    const isFirst = b === -halfBins;
    const isLast = b === halfBins - 1;
    const count = margins.filter(
      (m) => (isFirst ? m < hi : isLast ? m >= lo : m >= lo && m < hi)
    ).length;
    const mid = (lo + hi) / 2;
    buckets.push({
      bucketLabel: mid >= 0 ? `+${Math.round(lo)}` : `${Math.round(hi)}`,
      minMargin: lo,
      maxMargin: hi,
      count,
      pct: Number(((count / total) * 100).toFixed(1)),
      isWin: mid > 0,
    });
  }
  return buckets;
}

export function simulateMatchup(
  data: NormalizedLeagueData,
  input: MatchupSimulationInput
): MatchupSimulationResult {
  const mp = data.currentMatchupPeriod;
  const spNow = data.currentScoringPeriodId;
  const matchup = data.schedule.find(
    (m) =>
      m.matchupPeriodId === mp &&
      (m.home?.teamId === input.teamId || m.away?.teamId === input.teamId)
  );

  const myTeam = data.teams.find((t) => t.id === input.teamId) ?? data.teams[0];
  const isHome = matchup?.home?.teamId === myTeam.id;
  const mySide = isHome ? matchup?.home : matchup?.away;
  const oppSide = isHome ? matchup?.away : matchup?.home;
  const oppTeam = oppSide
    ? data.teams.find((t) => t.id === oppSide.teamId)
    : undefined;

  if (!oppTeam || !mySide || !oppSide) {
    return {
      matchupPeriodId: mp,
      myTeamId: myTeam.id,
      oppTeamId: null,
      oppTeamName: 'BYE WEEK',
      isBye: true,
      trials: input.trials ?? 2000,
      volatilityMultiplier: input.volatilityMultiplier ?? 1.0,
      winProb: 1,
      tieProb: 0,
      lossProb: 0,
      myCurrentScore: mySide?.totalPointsLive ?? 0,
      oppCurrentScore: 0,
      myTodayRemainingProj: 0,
      oppTodayRemainingProj: 0,
      myFutureDaysProj: 0,
      oppFutureDaysProj: 0,
      myProjectedScore: mySide?.totalPointsLive ?? 0,
      oppProjectedScore: 0,
      myFloor: mySide?.totalPointsLive ?? 0,
      myMedian: mySide?.totalPointsLive ?? 0,
      myCeiling: mySide?.totalPointsLive ?? 0,
      oppFloor: 0,
      oppMedian: 0,
      oppCeiling: 0,
      blowoutWinProb: 1,
      closeGameProb: 0,
      marginHistogram: [],
      myRemainingStarts: 0,
      oppRemainingStarts: 0,
      myWastedBenchGames: 0,
      oppWastedBenchGames: 0,
      categories: [],
      battlegroundStatIds: [],
      dailyTrajectory: [],
    };
  }

  // Apply optional What-If adds/drops to my roster
  const myRosterOn = (sp: number): NormalizedPlayer[] => {
    const dropSet = new Set(input.whatIfDropPlayerIds ?? []);
    const roster = rosterFor(myTeam, sp, spNow).filter((p) => !dropSet.has(p.id));
    for (const addId of input.whatIfAddPlayerIds ?? []) {
      const fa = data.freeAgents.find((p) => p.id === addId);
      if (fa && !roster.some((p) => p.id === fa.id)) roster.push({ ...fa, lineupSlotId: 12 });
    }
    return roster;
  };
  const oppBenchSet = new Set(input.opponentBenchPlayerIds ?? []);
  const oppRosterOn = (sp: number): NormalizedPlayer[] =>
    rosterFor(oppTeam, sp, spNow).filter((p) => !oppBenchSet.has(p.id));
  const useMatchupFactors = input.useMatchupFactors !== false;

  const weekSps = data.settings.matchupPeriods[mp] ?? [
    spNow,
    spNow + 1,
    spNow + 2,
    spNow + 3,
  ];

  // Determine remaining scoring periods (>= today)
  const nowMs = input.nowMs ?? Date.now();
  const remainingSps = weekSps.filter((sp) => sp >= spNow);
  const myCurrentScore = data.settings.isPointsLeague
    ? mySide.totalPointsLive || mySide.totalPoints
    : mySide.wins;
  const oppCurrentScore = data.settings.isPointsLeague
    ? oppSide.totalPointsLive || oppSide.totalPoints
    : oppSide.wins;

  // Day-by-day optimal lineup simulation for both teams
  // Start with explicit "Now (Actual)" anchor so today's projected points never look already locked in!
  const dailyTrajectory: DailyProjectionPoint[] = [
    {
      scoringPeriodId: spNow - 1,
      label: 'Now (Actual)',
      isAnchor: true,
      nbaGamesCount: 0,
      isOffNight: false,
      myStarts: 0,
      oppStarts: 0,
      myWastedBench: 0,
      oppWastedBench: 0,
      myDailyProj: 0,
      oppDailyProj: 0,
      myCumulativeProj: Number(myCurrentScore.toFixed(1)),
      oppCumulativeProj: Number(oppCurrentScore.toFixed(1)),
    },
  ];
  let myCumProj = myCurrentScore;
  let oppCumProj = oppCurrentScore;
  let myTodayRemainingProj = 0;
  let oppTodayRemainingProj = 0;
  let myFutureDaysProj = 0;
  let oppFutureDaysProj = 0;
  let myRemStarts = 0;
  let oppRemStarts = 0;
  let myWasted = 0;
  let oppWasted = 0;

  // Store per-game starts for Monte Carlo
  const myScheduledGames: Array<{ player: NormalizedPlayer; prob: number; matchupMult: number }> = [];
  const oppScheduledGames: Array<{ player: NormalizedPlayer; prob: number; matchupMult: number }> = [];

  const myRemStats: StatLine = {};
  const oppRemStats: StatLine = {};

  for (const sp of remainingSps) {
    // Only project UNPLAYED future games so started/live/final games today are never double-counted
    const scheduleFilter = {
      onlyUnplayed: true,
      nowMs,
      scoreboard: data.scoreboard,
    };
    const myRosterForSp = getRosterForScoringPeriod(
      myRosterOn(sp),
      data.freeAgents,
      sp,
      input.scheduledMoves
    );

    let myOpt: DailyLineupOptimization;
    const customSlots = input.dailyLineupOverrides?.[sp];
    if (customSlots) {
      const assignedIds = new Set<number>();
      const assignments: SlotAssignment[] = data.settings.activeSlots.map(
        (slotId, idx) => {
          const pid = customSlots[idx];
          const p =
            pid != null ? myRosterForSp.find((x) => x.id === pid) ?? null : null;
          const valid =
            p != null &&
            !assignedIds.has(p.id) &&
            p.eligibleSlots.includes(slotId) &&
            playerHasUnplayedGameOnDay(
              p,
              sp,
              data.proSchedule,
              nowMs,
              data.scoreboard
            ) &&
            getEffectivePlayProb(p, input.injuryOverrides) > 0;
          if (valid && p) {
            assignedIds.add(p.id);
            const prob = getEffectivePlayProb(p, input.injuryOverrides);
            return {
              slotId,
              slotLabel: SLOT_MAP[slotId] ?? `S${slotId}`,
              player: p,
              hasGame: true,
              dailyValue: Number((getPlayerValue(p, data.settings) * prob).toFixed(2)),
            };
          }
          return {
            slotId,
            slotLabel: SLOT_MAP[slotId] ?? `S${slotId}`,
            player: null,
            hasGame: false,
            dailyValue: 0,
          };
        }
      );
      const benchedWithGame = myRosterForSp.filter(
        (p) =>
          !assignedIds.has(p.id) &&
          playerHasUnplayedGameOnDay(p, sp, data.proSchedule, nowMs, data.scoreboard) &&
          getEffectivePlayProb(p, input.injuryOverrides) > 0
      );
      const benchedNoGame = myRosterForSp.filter(
        (p) => !assignedIds.has(p.id) && !benchedWithGame.includes(p)
      );
      myOpt = {
        scoringPeriodId: sp,
        assignments,
        benchedWithGame,
        benchedNoGame,
        totalProjectedValue: Number(
          assignments.reduce((s, a) => s + a.dailyValue, 0).toFixed(2)
        ),
        activeStartsCount: assignments.filter((a) => a.player !== null).length,
        openSlotIds: assignments.filter((a) => !a.player).map((a) => a.slotId),
        openSlotLabels: assignments.filter((a) => !a.player).map((a) => a.slotLabel),
      };
    } else {
      myOpt = optimizeDailyLineup(
        myRosterForSp,
        sp,
        data.settings,
        data.proSchedule,
        input.injuryOverrides,
        scheduleFilter
      );
    }

    const oppOpt = optimizeDailyLineup(
      oppRosterOn(sp),
      sp,
      data.settings,
      data.proSchedule,
      input.injuryOverrides,
      scheduleFilter
    );

    const myDayPts = myOpt.assignments.reduce((sum, a) => {
      if (!a.player) return sum;
      const prob = getEffectivePlayProb(a.player, input.injuryOverrides);
      const matchupMult = useMatchupFactors
        ? getGameMatchupFactor(a.player.proTeamId, sp, data.proSchedule).multiplier
        : 1.0;
      myScheduledGames.push({ player: a.player, prob, matchupMult });
      for (const [k, v] of Object.entries(a.player.splits.blended)) {
        myRemStats[k] = (myRemStats[k] ?? 0) + v * prob * matchupMult;
      }
      return sum + a.player.blendedFPG * prob * matchupMult;
    }, 0);

    const oppDayPts = oppOpt.assignments.reduce((sum, a) => {
      if (!a.player) return sum;
      const prob = getEffectivePlayProb(a.player, input.injuryOverrides);
      const matchupMult = useMatchupFactors
        ? getGameMatchupFactor(a.player.proTeamId, sp, data.proSchedule).multiplier
        : 1.0;
      oppScheduledGames.push({ player: a.player, prob, matchupMult });
      for (const [k, v] of Object.entries(a.player.splits.blended)) {
        oppRemStats[k] = (oppRemStats[k] ?? 0) + v * prob * matchupMult;
      }
      return sum + a.player.blendedFPG * prob * matchupMult;
    }, 0);

    myRemStarts += myOpt.activeStartsCount;
    oppRemStarts += oppOpt.activeStartsCount;
    myWasted += myOpt.benchedWithGame.length;
    oppWasted += oppOpt.benchedWithGame.length;

    if (data.settings.isPointsLeague) {
      myCumProj += myDayPts;
      oppCumProj += oppDayPts;
      if (sp === spNow) {
        myTodayRemainingProj += myDayPts;
        oppTodayRemainingProj += oppDayPts;
      } else {
        myFutureDaysProj += myDayPts;
        oppFutureDaysProj += oppDayPts;
      }
    }

    const nbaGamesCount = data.nbaGamesPerDay[sp] ?? 0;
    dailyTrajectory.push({
      scoringPeriodId: sp,
      label: formatScoringPeriodDate(sp, data.proSchedule, spNow),
      nbaGamesCount,
      isOffNight: nbaGamesCount > 0 && nbaGamesCount <= OFF_NIGHT_MAX_GAMES,
      myStarts: myOpt.activeStartsCount,
      oppStarts: oppOpt.activeStartsCount,
      myWastedBench: myOpt.benchedWithGame.length,
      oppWastedBench: oppOpt.benchedWithGame.length,
      myDailyProj: Number(myDayPts.toFixed(1)),
      oppDailyProj: Number(oppDayPts.toFixed(1)),
      myCumulativeProj: Number(myCumProj.toFixed(1)),
      oppCumulativeProj: Number(oppCumProj.toFixed(1)),
    });
  }

  // Optional Opponent Extra Streams What-If (modeled at top-5 available FA blended FP/G)
  const oppExtraStreams = Math.max(0, Math.min(6, input.opponentExtraStreams ?? 0));
  if (oppExtraStreams > 0 && data.freeAgents.length > 0) {
    const topFAs = [...data.freeAgents]
      .filter((p) => p.playProbability > 0)
      .sort((a, b) => b.blendedFPG - a.blendedFPG)
      .slice(0, 5);
    const streamTemplate = topFAs[Math.min(2, topFAs.length - 1)] ?? data.freeAgents[0];
    for (let s = 0; s < oppExtraStreams; s++) {
      oppScheduledGames.push({ player: streamTemplate, prob: 1.0, matchupMult: 1.0 });
      oppRemStarts += 1;
      if (data.settings.isPointsLeague) {
        oppCumProj += streamTemplate.blendedFPG;
        oppFutureDaysProj += streamTemplate.blendedFPG;
      }
    }
  }

  // Monte Carlo simulation
  const trials = input.trials ?? 2000;
  const volMult = input.volatilityMultiplier ?? 1.0;
  const rng = createRng(input.seed ?? 202700 + mp * 100 + myTeam.id);
  const puntSet = new Set(input.puntStats ?? []);

  let wins = 0;
  let ties = 0;
  let losses = 0;
  let blowouts = 0;
  let closeGames = 0;
  const myTrialScores: number[] = [];
  const oppTrialScores: number[] = [];
  const margins: number[] = [];

  if (data.settings.isPointsLeague) {
    for (let t = 0; t < trials; t++) {
      let myTotal = myCurrentScore;
      for (const g of myScheduledGames) {
        if (g.prob < 1 && rng() > g.prob) continue;
        const mean = g.player.blendedFPG * g.matchupMult;
        const std = Math.max(5, mean * (g.player.volatilityPct || 0.32)) * volMult;
        myTotal += Math.max(0, sampleNormal(rng, mean, std));
      }
      let oppTotal = oppCurrentScore;
      for (const g of oppScheduledGames) {
        if (g.prob < 1 && rng() > g.prob) continue;
        const mean = g.player.blendedFPG * g.matchupMult;
        const std = Math.max(5, mean * (g.player.volatilityPct || 0.32)) * volMult;
        oppTotal += Math.max(0, sampleNormal(rng, mean, std));
      }
      const margin = myTotal - oppTotal;
      myTrialScores.push(myTotal);
      oppTrialScores.push(oppTotal);
      margins.push(margin);
      if (margin > 0.05) wins++;
      else if (margin < -0.05) losses++;
      else ties++;
      if (margin >= 75) blowouts++;
      if (Math.abs(margin) <= 25) closeGames++;
    }

    myTrialScores.sort((a, b) => a - b);
    oppTrialScores.sort((a, b) => a - b);

    return {
      matchupPeriodId: mp,
      myTeamId: myTeam.id,
      oppTeamId: oppTeam.id,
      oppTeamName: oppTeam.name,
      isBye: false,
      trials,
      volatilityMultiplier: volMult,
      winProb: Number((wins / trials).toFixed(3)),
      tieProb: Number((ties / trials).toFixed(3)),
      lossProb: Number((losses / trials).toFixed(3)),
      myCurrentScore: Number(myCurrentScore.toFixed(1)),
      oppCurrentScore: Number(oppCurrentScore.toFixed(1)),
      myTodayRemainingProj: Number(myTodayRemainingProj.toFixed(1)),
      oppTodayRemainingProj: Number(oppTodayRemainingProj.toFixed(1)),
      myFutureDaysProj: Number(myFutureDaysProj.toFixed(1)),
      oppFutureDaysProj: Number(oppFutureDaysProj.toFixed(1)),
      myProjectedScore: Number(myCumProj.toFixed(1)),
      oppProjectedScore: Number(oppCumProj.toFixed(1)),
      myFloor: percentile(myTrialScores, 0.1),
      myMedian: percentile(myTrialScores, 0.5),
      myCeiling: percentile(myTrialScores, 0.9),
      oppFloor: percentile(oppTrialScores, 0.1),
      oppMedian: percentile(oppTrialScores, 0.5),
      oppCeiling: percentile(oppTrialScores, 0.9),
      blowoutWinProb: Number((blowouts / trials).toFixed(3)),
      closeGameProb: Number((closeGames / trials).toFixed(3)),
      marginHistogram: buildMarginHistogram(margins, true),
      myRemainingStarts: myRemStarts,
      oppRemainingStarts: oppRemStarts,
      myWastedBenchGames: myWasted,
      oppWastedBenchGames: oppWasted,
      categories: [],
      battlegroundStatIds: [],
      dailyTrajectory,
    };
  }

  // Category / Roto Matchup Simulation
  const cats = data.settings.scoringCategories;
  const catWinsCount: Record<string, number> = {};
  for (const c of cats) catWinsCount[c.statId] = 0;

  for (let t = 0; t < trials; t++) {
    const mySim: StatLine = {};
    const oppSim: StatLine = {};

    for (const [k, obj] of Object.entries(mySide.cumulativeStats)) {
      mySim[k] = obj.value;
    }
    for (const [k, obj] of Object.entries(oppSide.cumulativeStats)) {
      oppSim[k] = obj.value;
    }

    for (const g of myScheduledGames) {
      if (g.prob < 1 && rng() > g.prob) continue;
      for (const [k, avg] of Object.entries(g.player.splits.blended)) {
        if (PERCENTAGE_STAT_COMPONENTS[k]) continue;
        const std = Math.max(0.4, Math.abs(avg) * 0.42);
        mySim[k] = (mySim[k] ?? 0) + Math.max(0, sampleNormal(rng, avg, std));
      }
    }
    for (const g of oppScheduledGames) {
      if (g.prob < 1 && rng() > g.prob) continue;
      for (const [k, avg] of Object.entries(g.player.splits.blended)) {
        if (PERCENTAGE_STAT_COMPONENTS[k]) continue;
        const std = Math.max(0.4, Math.abs(avg) * 0.42);
        oppSim[k] = (oppSim[k] ?? 0) + Math.max(0, sampleNormal(rng, avg, std));
      }
    }

    let myCatW = 0;
    let oppCatW = 0;
    for (const c of cats) {
      const pct = PERCENTAGE_STAT_COMPONENTS[c.statId];
      const mv = pct
        ? (mySim[pct.att] ?? 0) > 0
          ? (mySim[pct.made] ?? 0) / (mySim[pct.att] ?? 1)
          : 0
        : (mySim[c.statId] ?? 0);
      const ov = pct
        ? (oppSim[pct.att] ?? 0) > 0
          ? (oppSim[pct.made] ?? 0) / (oppSim[pct.att] ?? 1)
          : 0
        : (oppSim[c.statId] ?? 0);

      const myBetter = c.isReverseItem ? mv < ov - 1e-6 : mv > ov + 1e-6;
      const oppBetter = c.isReverseItem ? ov < mv - 1e-6 : ov > mv + 1e-6;
      if (myBetter) {
        catWinsCount[c.statId]++;
        myCatW++;
      } else if (oppBetter) {
        oppCatW++;
      }
    }

    const catMargin = myCatW - oppCatW;
    margins.push(catMargin);
    myTrialScores.push(myCatW);
    oppTrialScores.push(oppCatW);
    if (myCatW > oppCatW) wins++;
    else if (oppCatW > myCatW) losses++;
    else ties++;
    if (catMargin >= 3) blowouts++;
    if (Math.abs(catMargin) <= 1) closeGames++;
  }
  myTrialScores.sort((a, b) => a - b);
  oppTrialScores.sort((a, b) => a - b);

  const categories: CategoryProjection[] = cats.map((c) => {
    const pct = PERCENTAGE_STAT_COMPONENTS[c.statId];
    let myCurr = mySide.cumulativeStats[c.statId]?.value ?? 0;
    let oppCurr = oppSide.cumulativeStats[c.statId]?.value ?? 0;
    let myProj = myCurr + (myRemStats[c.statId] ?? 0);
    let oppProj = oppCurr + (oppRemStats[c.statId] ?? 0);

    if (pct) {
      const myCurrM = mySide.cumulativeStats[pct.made]?.value ?? 0;
      const myCurrA = mySide.cumulativeStats[pct.att]?.value ?? 0;
      const oppCurrM = oppSide.cumulativeStats[pct.made]?.value ?? 0;
      const oppCurrA = oppSide.cumulativeStats[pct.att]?.value ?? 0;
      myCurr = myCurrA > 0 ? myCurrM / myCurrA : 0;
      oppCurr = oppCurrA > 0 ? oppCurrM / oppCurrA : 0;
      const myTotA = myCurrA + (myRemStats[pct.att] ?? 0);
      const oppTotA = oppCurrA + (oppRemStats[pct.att] ?? 0);
      myProj = myTotA > 0 ? (myCurrM + (myRemStats[pct.made] ?? 0)) / myTotA : 0;
      oppProj = oppTotA > 0 ? (oppCurrM + (oppRemStats[pct.made] ?? 0)) / oppTotA : 0;
    }

    const wp = Number((catWinsCount[c.statId] / trials).toFixed(3));
    const classification: CategoryProjection['classification'] =
      wp >= 0.82 ? 'LOCKED_WIN' : wp <= 0.22 ? 'UPHILL' : 'BATTLEGROUND';

    return {
      statId: c.statId,
      abbrev: c.abbrev,
      isReverse: c.isReverseItem,
      isPercentage: c.isPercentage,
      isPunted: puntSet.has(c.statId),
      myCurrent: Number(myCurr.toFixed(c.isPercentage ? 3 : 1)),
      oppCurrent: Number(oppCurr.toFixed(c.isPercentage ? 3 : 1)),
      myProjected: Number(myProj.toFixed(c.isPercentage ? 3 : 1)),
      oppProjected: Number(oppProj.toFixed(c.isPercentage ? 3 : 1)),
      diff: Number((myProj - oppProj).toFixed(c.isPercentage ? 3 : 1)),
      winProb: wp,
      classification,
    };
  });

  const myProjCatWins = categories.filter((c) => c.winProb >= 0.5).length;
  const oppProjCatWins = categories.filter((c) => c.winProb < 0.5).length;

  return {
    matchupPeriodId: mp,
    myTeamId: myTeam.id,
    oppTeamId: oppTeam.id,
    oppTeamName: oppTeam.name,
    isBye: false,
    trials,
    volatilityMultiplier: volMult,
    winProb: Number((wins / trials).toFixed(3)),
    tieProb: Number((ties / trials).toFixed(3)),
    lossProb: Number((losses / trials).toFixed(3)),
    myCurrentScore: mySide.wins,
    oppCurrentScore: oppSide.wins,
    myTodayRemainingProj: 0,
    oppTodayRemainingProj: 0,
    myFutureDaysProj: 0,
    oppFutureDaysProj: 0,
    myProjectedScore: myProjCatWins,
    oppProjectedScore: oppProjCatWins,
    myFloor: percentile(myTrialScores, 0.1),
    myMedian: percentile(myTrialScores, 0.5),
    myCeiling: percentile(myTrialScores, 0.9),
    oppFloor: percentile(oppTrialScores, 0.1),
    oppMedian: percentile(oppTrialScores, 0.5),
    oppCeiling: percentile(oppTrialScores, 0.9),
    blowoutWinProb: Number((blowouts / trials).toFixed(3)),
    closeGameProb: Number((closeGames / trials).toFixed(3)),
    marginHistogram: buildMarginHistogram(margins, false),
    myRemainingStarts: myRemStarts,
    oppRemainingStarts: oppRemStarts,
    myWastedBenchGames: myWasted,
    oppWastedBenchGames: oppWasted,
    categories,
    battlegroundStatIds: categories
      .filter((c) => c.classification === 'BATTLEGROUND' && !c.isPunted)
      .map((c) => c.statId),
    dailyTrajectory,
  };
}

// Helper for quick projected FP check
export function computeProjectedPointsForLineup(
  players: NormalizedPlayer[],
  weights: Record<string, number>
): number {
  return players.reduce(
    (sum, p) => sum + computeFantasyPoints(p.splits.blended, weights),
    0
  );
}
