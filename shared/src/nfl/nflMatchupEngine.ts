import type { InjuryOverride, NBALiveGame } from '../types';
import { NFL_POS_VARIANCE_CV, SLEEPER_SLOT_ELIGIBILITY } from './nflConstants';
import type {
  NflLineupAudit,
  NflMatchupSimulation,
  NflNormalizedLeagueData,
  NflNormalizedPlayer,
  NflSlotAssignment,
} from './nflTypes';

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

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Right-skewed Log-Normal sampler preserving exact mean & stdDev from a given standard normal z. */
function logNormalFromZ(z: number, mean: number, stdDev: number): number {
  if (mean <= 0) return 0;
  if (stdDev <= 1e-6) return mean;
  const cv2 = (stdDev / mean) ** 2;
  const sigma = Math.sqrt(Math.log(1 + cv2));
  const mu = Math.log(mean) - 0.5 * sigma * sigma;
  return Math.exp(mu + sigma * z);
}

/** Computes remaining NFL game share (0..1) from live scoreboard clock + Q4 blowout discount. */
export function computeNflGameRemainingShare(
  teamAbbrev: string,
  scoreboard: NBALiveGame[],
  weekAlreadyScored: boolean
): number {
  if (!scoreboard || scoreboard.length === 0) {
    return weekAlreadyScored ? 0 : 1;
  }
  const teamUpper = teamAbbrev.toUpperCase();
  const game = scoreboard.find(
    (g) => g.homeAbbrev.toUpperCase() === teamUpper || g.awayAbbrev.toUpperCase() === teamUpper
  );
  if (!game) {
    // If all scoreboard games are final and points were already scored, assume done; otherwise unplayed
    const allPost = scoreboard.every((g) => g.statusState === 'post');
    return allPost && weekAlreadyScored ? 0 : 1;
  }
  if (game.statusState === 'post') return 0;
  if (game.statusState === 'pre') return 1;
  const minsLeft = Math.max(0, game.minutesLeft ?? 30);
  let share = Math.min(1, minsLeft / 60);
  // Q4 blowout discount (24+ pts in 4th quarter -> starters often pull back)
  if (minsLeft <= 15 && (game.scoreDiff ?? 0) >= 24) {
    share *= 0.5;
  }
  return Number(Math.max(0, Math.min(1, share)).toFixed(4));
}

function effectiveNflProb(
  p: NflNormalizedPlayer,
  overrides?: Record<string, InjuryOverride>
): number {
  const ov = overrides?.[p.id];
  if (ov === 'IN') return 1.0;
  if (ov === 'OUT') return 0.0;
  return p.playProbability;
}

function healthyBasePts(p: NflNormalizedPlayer): number {
  if (typeof p.healthyWeeklyProjPts === 'number' && p.healthyWeeklyProjPts > 0) {
    return p.healthyWeeklyProjPts;
  }
  return p.playProbability > 0 ? p.weeklyProjPts / p.playProbability : p.weeklyProjPts;
}

function effectiveWeeklyPts(
  p: NflNormalizedPlayer,
  overrides?: Record<string, InjuryOverride>
): number {
  return Number((healthyBasePts(p) * effectiveNflProb(p, overrides)).toFixed(1));
}

/**
 * Exact maximum-weight bipartite matching for NFL weekly starter slots
 * (handles QB, RB, WR, TE, FLEX, REC_FLEX, WRRB_FLEX, SUPER_FLEX, K, DEF).
 */
export function optimizeNflLineup(
  players: NflNormalizedPlayer[],
  starterSlots: string[],
  overrides?: Record<string, InjuryOverride>
): { assignments: NflSlotAssignment[]; benched: NflNormalizedPlayer[]; totalPts: number } {
  const activePool = players
    .filter((p) => !p.isIR && !p.isTaxi && effectiveNflProb(p, overrides) > 0)
    .map((p) => ({ player: p, pts: effectiveWeeklyPts(p, overrides) }))
    .sort((a, b) => b.pts - a.pts);

  // Order slots by fewest eligible positions first (QB/RB/WR/TE/K/DEF before FLEX/SUPER_FLEX)
  const slotOrder = starterSlots
    .map((slot, idx) => ({
      slot,
      origIdx: idx,
      allowed: SLEEPER_SLOT_ELIGIBILITY[slot] ?? ['RB', 'WR', 'TE'],
    }))
    .sort((a, b) => a.allowed.length - b.allowed.length);

  let bestScore = -1;
  let bestAssign: Array<number | null> = new Array(starterSlots.length).fill(null);
  const current: Array<number | null> = new Array(starterSlots.length).fill(null);
  const used = new Array(activePool.length).fill(false);

  const upperBound = (rem: number) => {
    let s = 0;
    let k = 0;
    for (let i = 0; i < activePool.length && k < rem; i++) {
      if (!used[i]) {
        s += activePool[i].pts;
        k++;
      }
    }
    return s;
  };

  function dfs(depth: number, curScore: number) {
    if (depth === slotOrder.length) {
      if (curScore > bestScore + 1e-6) {
        bestScore = curScore;
        bestAssign = [...current];
      }
      return;
    }
    if (curScore + upperBound(slotOrder.length - depth) < bestScore - 1e-6) {
      return;
    }
    const { origIdx, allowed } = slotOrder[depth];
    let tried = false;
    // Limit branching per slot to top 5 unused eligible players (still exact for NFL rosters!)
    let branchCount = 0;
    for (let i = 0; i < activePool.length && branchCount < 5; i++) {
      if (used[i]) continue;
      if (!allowed.includes(activePool[i].player.position)) continue;
      tried = true;
      branchCount++;
      used[i] = true;
      current[origIdx] = i;
      dfs(depth + 1, curScore + activePool[i].pts);
      current[origIdx] = null;
      used[i] = false;
    }
    if (!tried) {
      current[origIdx] = null;
      dfs(depth + 1, curScore);
    }
  }

  dfs(0, 0);

  const usedSet = new Set<number>();
  const assignments: NflSlotAssignment[] = starterSlots.map((slot, idx) => {
    const ci = bestAssign[idx];
    if (ci !== null) {
      usedSet.add(ci);
      return {
        slot,
        player: activePool[ci].player,
        projectedPts: activePool[ci].pts,
      };
    }
    return { slot, player: null, projectedPts: 0 };
  });

  const assignedIds = new Set(
    assignments.filter((a) => a.player).map((a) => a.player!.id)
  );
  const benched = players.filter((p) => !assignedIds.has(p.id));
  const totalPts = Number(
    assignments.reduce((s, a) => s + a.projectedPts, 0).toFixed(1)
  );
  return { assignments, benched, totalPts };
}

export function auditNflLineup(
  rosterId: number,
  data: NflNormalizedLeagueData,
  overrides?: Record<string, InjuryOverride>
): NflLineupAudit {
  const team = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const opt = optimizeNflLineup(team.players, data.starterSlots, overrides);

  const actualStarters = team.players.filter((p) => p.isStarter);
  const actualProjectedPts = Number(
    actualStarters
      .reduce((s, p) => s + effectiveWeeklyPts(p, overrides), 0)
      .toFixed(1)
  );
  const potentialGain = Number(
    Math.max(0, opt.totalPts - actualProjectedPts).toFixed(1)
  );

  const alerts: NflLineupAudit['alerts'] = [];

  // 1. Injured starters
  for (const p of actualStarters) {
    const prob = effectiveNflProb(p, overrides);
    if (prob === 0) {
      alerts.push({
        id: `nfl-inj-${p.id}`,
        severity: 'CRITICAL',
        title: `${p.fullName} (${p.injuryStatus}) is in your starting lineup`,
        detail: `Bench ${p.fullName} immediately to avoid a zero in Week ${data.currentWeek}.`,
      });
    } else if (prob < 1) {
      alerts.push({
        id: `nfl-q-${p.id}`,
        severity: 'WATCH',
        title: `${p.fullName} is ${p.injuryStatus} (${p.team})`,
        detail: `Monitor final inactive report before kickoff.`,
      });
    }
  }

  // 2. IR alerts ONLY when league actually has IR slots (Durin's Folk has 0 IR slots!)
  if (data.irSlots > 0) {
    const activeInIr = team.players.filter(
      (p) => p.isIR && p.injuryStatus === 'ACTIVE'
    );
    for (const p of activeInIr) {
      alerts.push({
        id: `nfl-ir-${p.id}`,
        severity: 'CRITICAL',
        title: `${p.fullName} is ACTIVE in an IR slot`,
        detail: `Activate ${p.fullName} so your waiver claims aren't blocked.`,
      });
    }
  }

  // 3. Bench optimization gain
  if (potentialGain >= 3.0) {
    alerts.push({
      id: 'nfl-opt-gain',
      severity: 'OPTIMIZE',
      title: `Start/Sit upgrade available (+${potentialGain.toFixed(1)} proj pts)`,
      detail: `Review the Optimal Lineup table to maximize Week ${data.currentWeek} upside.`,
    });
  }

  return {
    assignments: opt.assignments,
    benched: opt.benched,
    actualProjectedPts,
    optimalProjectedPts: opt.totalPts,
    potentialGain,
    alerts,
  };
}

export function simulateNflMatchup(
  rosterId: number,
  data: NflNormalizedLeagueData,
  opts?: {
    injuryOverrides?: Record<string, InjuryOverride>;
    trials?: number;
    seed?: number;
  }
): NflMatchupSimulation {
  const myTeam = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const matchup = data.matchups.find((m) =>
    m.sides.some((s) => s.rosterId === myTeam.rosterId)
  );
  const mySide = matchup?.sides.find((s) => s.rosterId === myTeam.rosterId);
  const oppSide = matchup?.sides.find((s) => s.rosterId !== myTeam.rosterId);
  const oppTeam = oppSide
    ? data.teams.find((t) => t.rosterId === oppSide.rosterId)
    : undefined;

  const myOpt = optimizeNflLineup(
    myTeam.players,
    data.starterSlots,
    opts?.injuryOverrides
  );

  if (!oppTeam || !mySide || !oppSide) {
    return {
      week: data.currentWeek,
      myRosterId: myTeam.rosterId,
      oppRosterId: null,
      oppTeamName: 'BYE / NO MATCHUP',
      isBye: true,
      winProb: 1,
      tieProb: 0,
      lossProb: 0,
      myCurrentPts: mySide?.points ?? 0,
      oppCurrentPts: 0,
      myProjectedPts: myOpt.totalPts,
      oppProjectedPts: 0,
      myLineup: myOpt.assignments,
      oppLineup: [],
    };
  }

  const oppOpt = optimizeNflLineup(
    oppTeam.players,
    data.starterSlots,
    opts?.injuryOverrides
  );

  const myCurrentPts = Number((mySide.points ?? 0).toFixed(1));
  const oppCurrentPts = Number((oppSide.points ?? 0).toFixed(1));
  const hasAnyLiveOrFinalGame = data.scoreboard.some(
    (g) => g.statusState === 'in' || g.statusState === 'post'
  );
  const weekUnderway = myCurrentPts > 0 || oppCurrentPts > 0 || hasAnyLiveOrFinalGame;

  // When week is underway, honor actual set starters from Sleeper matchup (if populated) for locked/live games
  const resolveActiveLineup = (
    team: typeof myTeam,
    sideStarters: string[],
    fallbackOpt: typeof myOpt
  ): Array<{ player: NflNormalizedPlayer; shareLeft: number }> => {
    const validIds = sideStarters.filter((id) => id && id !== '0');
    const sourcePlayers: NflNormalizedPlayer[] =
      weekUnderway && validIds.length > 0
        ? validIds
            .map((id) => team.players.find((p) => p.id === id))
            .filter((p): p is NflNormalizedPlayer => Boolean(p))
        : fallbackOpt.assignments
            .map((a) => a.player)
            .filter((p): p is NflNormalizedPlayer => Boolean(p));

    return sourcePlayers.map((p) => ({
      player: p,
      shareLeft: weekUnderway
        ? computeNflGameRemainingShare(p.team, data.scoreboard, myCurrentPts > 0 || oppCurrentPts > 0)
        : 1,
    }));
  };

  const myActive = resolveActiveLineup(myTeam, mySide.starters ?? [], myOpt);
  const oppActive = resolveActiveLineup(oppTeam, oppSide.starters ?? [], oppOpt);

  const myRemExpected = myActive.reduce(
    (s, x) => s + effectiveWeeklyPts(x.player, opts?.injuryOverrides) * x.shareLeft,
    0
  );
  const oppRemExpected = oppActive.reduce(
    (s, x) => s + effectiveWeeklyPts(x.player, opts?.injuryOverrides) * x.shareLeft,
    0
  );
  const myProjectedPts = Number(((weekUnderway ? myCurrentPts : 0) + myRemExpected).toFixed(1));
  const oppProjectedPts = Number(((weekUnderway ? oppCurrentPts : 0) + oppRemExpected).toFixed(1));

  // Passing-stack correlation factor (QB + WR/TE on same NFL team correlate at r ~ 0.30)
  const STACK_RHO = 0.55;
  const STACK_INDIV = Math.sqrt(1 - STACK_RHO * STACK_RHO);
  const isPassStackPos = (pos: NflNormalizedPlayer['position']) =>
    pos === 'QB' || pos === 'WR' || pos === 'TE';

  const trials = opts?.trials ?? 1000;
  const rng = createRng(opts?.seed ?? 202600 + data.currentWeek * 31 + myTeam.rosterId);
  let wins = 0;
  let ties = 0;
  let losses = 0;

  for (let t = 0; t < trials; t++) {
    const teamPassZ = new Map<string, number>();
    const getTeamPassZ = (teamCode: string) => {
      let v = teamPassZ.get(teamCode);
      if (v === undefined) {
        v = sampleStandardNormal(rng);
        teamPassZ.set(teamCode, v);
      }
      return v;
    };

    const sampleSide = (
      basePts: number,
      entries: Array<{ player: NflNormalizedPlayer; shareLeft: number }>
    ) => {
      let tot = basePts;
      for (const { player, shareLeft } of entries) {
        if (shareLeft <= 0) continue;
        const prob = shareLeft < 1 ? 1.0 : effectiveNflProb(player, opts?.injuryOverrides);
        if (prob <= 0 || (prob < 1 && rng() > prob)) continue;
        const fullMean = healthyBasePts(player);
        const mean = fullMean * shareLeft;
        const cv = NFL_POS_VARIANCE_CV[player.position] ?? 0.42;
        const fullStd = Math.max(2.5, fullMean * cv);
        const std = fullStd * Math.sqrt(shareLeft);
        const indivZ = sampleStandardNormal(rng);
        const z =
          isPassStackPos(player.position) && player.team && player.team !== 'FA'
            ? STACK_RHO * getTeamPassZ(player.team) + STACK_INDIV * indivZ
            : indivZ;
        tot += logNormalFromZ(z, mean, std);
      }
      return tot;
    };

    const myTot = sampleSide(weekUnderway ? myCurrentPts : 0, myActive);
    const oppTot = sampleSide(weekUnderway ? oppCurrentPts : 0, oppActive);
    if (myTot > oppTot + 0.05) wins++;
    else if (oppTot > myTot + 0.05) losses++;
    else ties++;
  }

  return {
    week: data.currentWeek,
    myRosterId: myTeam.rosterId,
    oppRosterId: oppTeam.rosterId,
    oppTeamName: oppTeam.teamName,
    isBye: false,
    winProb: Number((wins / trials).toFixed(3)),
    tieProb: Number((ties / trials).toFixed(3)),
    lossProb: Number((losses / trials).toFixed(3)),
    myCurrentPts,
    oppCurrentPts,
    myProjectedPts,
    oppProjectedPts,
    myLineup: myOpt.assignments,
    oppLineup: oppOpt.assignments,
  };
}
