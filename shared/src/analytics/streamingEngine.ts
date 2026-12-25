import { rosterFor } from '../pendingMoves';
import { OFF_NIGHT_MAX_GAMES } from '../constants';
import type {
  InjuryOverride,
  NormalizedLeagueData,
  NormalizedPlayer,
  OpenSlotDay,
  StreamChainPlan,
  StreamerCandidate,
  StreamingPlanResult,
} from '../types';
import {
  getEffectivePlayProb,
  optimizeDailyLineup,
} from './lineupEngine';
import { simulateMatchup } from './matchupEngine';
import {
  countUnplayedNbaGamesOnDay,
  formatScoringPeriodDate,
  getScoringPeriodShortDate,
  isGameAddableForStreaming,
  playerHasUnplayedGameOnDay,
} from './scheduleUtils';
import { getPlayerValue } from './valuationEngine';

export function buildStreamingPlan(
  teamId: number,
  data: NormalizedLeagueData,
  opts?: {
    puntStats?: string[];
    battlegroundStatIds?: string[];
    injuryOverrides?: Record<number, InjuryOverride>;
    nowMs?: number;
    /** Suggest only players with no injury designation. */
    hideInjured?: boolean;
  }
): StreamingPlanResult {
  const team = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const spNow = data.currentScoringPeriodId;
  const mp = data.currentMatchupPeriod;
  const settings = data.settings;
  const nowMs = opts?.nowMs ?? Date.now();
  const scheduleFilter = {
    onlyUnplayed: true,
    nowMs,
    scoreboard: data.scoreboard,
  };

  const thisWeekSps = (settings.matchupPeriods[mp] ?? [spNow, spNow + 1, spNow + 2, spNow + 3])
    .filter((sp) => sp >= spNow);
  const nextWeekSps = settings.matchupPeriods[mp + 1] ?? [];

  const computeOpenDays = (sps: number[]): OpenSlotDay[] =>
    sps.map((sp) => {
      const unplayedGames = countUnplayedNbaGamesOnDay(
        sp,
        data.proSchedule,
        nowMs,
        data.scoreboard
      );
      const opt = optimizeDailyLineup(
        rosterFor(team, sp, spNow),
        sp,
        settings,
        data.proSchedule,
        opts?.injuryOverrides,
        scheduleFilter
      );
      const nbaGamesCount = data.nbaGamesPerDay[sp] ?? 0;
      const isLockedDay = sp === spNow && nbaGamesCount > 0 && unplayedGames === 0;
      return {
        scoringPeriodId: sp,
        label: isLockedDay
          ? `${getScoringPeriodShortDate(sp, data.proSchedule)} (Locked)`
          : formatScoringPeriodDate(sp, data.proSchedule, spNow),
        nbaGamesCount,
        isOffNight: nbaGamesCount > 0 && nbaGamesCount <= OFF_NIGHT_MAX_GAMES,
        openSlotCount: isLockedDay ? 0 : opt.openSlotIds.length,
        openSlotLabels: isLockedDay ? [] : opt.openSlotLabels,
        activeStarts: opt.activeStartsCount,
      };
    });

  const thisWeekDays = computeOpenDays(thisWeekSps);
  const nextWeekDays = computeOpenDays(nextWeekSps);

  // Baseline daily optimal values for current roster (unplayed games only)
  const baselineBySp: Record<number, { value: number; starts: number }> = {};
  for (const sp of thisWeekSps) {
    const opt = optimizeDailyLineup(
      rosterFor(team, sp, spNow),
      sp,
      settings,
      data.proSchedule,
      opts?.injuryOverrides,
      scheduleFilter
    );
    baselineBySp[sp] = {
      value: opt.totalProjectedValue,
      starts: opt.activeStartsCount,
    };
  }

  // Score drop candidates on current roster
  const dropCandidates = rosterFor(team, Infinity, spNow)
    .map((p) => {
      let remGames = 0;
      for (const sp of thisWeekSps) {
        if (playerHasUnplayedGameOnDay(p, sp, data.proSchedule, nowMs, data.scoreboard)) {
          remGames++;
        }
      }
      const val = getPlayerValue(p, settings);
      // Lower value + fewer remaining games + injured = higher drop score
      const dropScore = Number(
        (
          (settings.isPointsLeague ? 60 - val : 10 - val) +
          (4 - Math.min(4, remGames)) * 2.5 +
          (p.playProbability === 0 ? 8 : 0)
        ).toFixed(2)
      );
      return {
        player: p,
        remainingUsableStarts: remGames,
        dropScore,
        reason:
          p.playProbability === 0
            ? `${p.injuryStatus} · ${remGames}g left`
            : `${val.toFixed(1)} ${settings.isPointsLeague ? 'FP/G' : 'Z'} · ${remGames}g left`,
      };
    })
    .sort((a, b) => b.dropScore - a.dropScore);

  const primaryDrop = dropCandidates[0]?.player ?? null;
  const rosterWithoutDrop = (sp: number) =>
    rosterFor(team, sp, spNow).filter((p) => p.id !== primaryDrop?.id);

  const battlegroundSet = new Set(opts?.battlegroundStatIds ?? []);
  const puntSet = new Set(opts?.puntStats ?? []);

  // Score every available free agent / waiver player
  const rankedFreeAgents: StreamerCandidate[] = data.freeAgents
    .filter((fa) => {
      const playProb = getEffectivePlayProb(fa, opts?.injuryOverrides);
      return opts?.hideInjured ? playProb >= 1 : playProb > 0;
    })
    .map((fa) => {
      const gameSps: number[] = [];
      const usableSps: number[] = [];
      const gameDateLabels: string[] = [];
      const usableDateLabels: string[] = [];
      let extraStartsAdded = 0;
      let upgradeStartsCount = 0;
      let offNightGames = 0;
      let projectedWeeklyImpact = 0;

      for (const sp of thisWeekSps) {
        if (
          !isGameAddableForStreaming(
            fa,
            sp,
            spNow,
            data.proSchedule,
            nowMs,
            data.scoreboard
          )
        ) {
          continue;
        }
        const shortDate = getScoringPeriodShortDate(sp, data.proSchedule);
        gameSps.push(sp);
        gameDateLabels.push(shortDate);
        const nbaGames = data.nbaGamesPerDay[sp] ?? 0;
        if (nbaGames > 0 && nbaGames <= OFF_NIGHT_MAX_GAMES) offNightGames++;

        // Exact delta in optimal team lineup value when adding this FA (in place of primaryDrop)
        const withFa = optimizeDailyLineup(
          [...rosterWithoutDrop(sp), { ...fa, lineupSlotId: 12 }],
          sp,
          settings,
          data.proSchedule,
          opts?.injuryOverrides,
          scheduleFilter
        );
        const base = baselineBySp[sp];
        const deltaVal = Math.max(0, withFa.totalProjectedValue - base.value);
        const faInLineup = withFa.assignments.some((a) => a.player?.id === fa.id);
        const isExtraStart = faInLineup && withFa.activeStartsCount > base.starts;
        const isUpgradeStart = faInLineup && !isExtraStart && deltaVal > 0.5;

        if (isExtraStart || isUpgradeStart) {
          usableSps.push(sp);
          usableDateLabels.push(shortDate);
          if (isExtraStart) extraStartsAdded++;
          else upgradeStartsCount++;
          projectedWeeklyImpact += deltaVal;
        }
      }

      // Need-weighted multiplier for Category leagues
      let needBoost = 1.0;
      if (!settings.isPointsLeague && battlegroundSet.size > 0) {
        let bgZ = 0;
        for (const statId of battlegroundSet) {
          if (!puntSet.has(statId)) {
            bgZ += fa.zScoresByStat[statId] ?? 0;
          }
        }
        needBoost = Math.max(0.4, 1 + bgZ * 0.25);
      }

      const edgeScore = Number(
        (
          projectedWeeklyImpact * needBoost +
          usableSps.length * (settings.isPointsLeague ? 3.5 : 0.6) +
          offNightGames * (settings.isPointsLeague ? 2.5 : 0.4)
        ).toFixed(2)
      );

      const reasonParts: string[] = [];
      if (extraStartsAdded > 0 && upgradeStartsCount > 0) {
        reasonParts.push(
          `${extraStartsAdded} extra start${extraStartsAdded > 1 ? 's' : ''} + ${upgradeStartsCount} upgrade${upgradeStartsCount > 1 ? 's' : ''}`
        );
      } else if (extraStartsAdded > 0) {
        reasonParts.push(
          `${extraStartsAdded} extra start${extraStartsAdded > 1 ? 's' : ''}`
        );
      } else if (upgradeStartsCount > 0) {
        reasonParts.push(
          `${upgradeStartsCount} starter upgrade${upgradeStartsCount > 1 ? 's' : ''}`
        );
      } else {
        reasonParts.push(`0 usable / ${gameSps.length} rem`);
      }
      if (usableDateLabels.length > 0) {
        reasonParts.push(usableDateLabels.join(', '));
      } else if (gameDateLabels.length > 0) {
        reasonParts.push(gameDateLabels.join(', '));
      }
      if (offNightGames > 0) reasonParts.push(`${offNightGames} off-night`);

      return {
        player: fa,
        totalRemainingGames: gameSps.length,
        usableStartsAdded: usableSps.length,
        extraStartsAdded,
        upgradeStartsCount,
        offNightGames,
        projectedWeeklyImpact: Number(projectedWeeklyImpact.toFixed(1)),
        edgeScore,
        gameScoringPeriods: gameSps,
        usableScoringPeriods: usableSps,
        gameDateLabels,
        usableDateLabels,
        reason: reasonParts.join(' · '),
      };
    })
    .filter((c) => c.totalRemainingGames > 0)
    .sort((a, b) => b.edgeScore - a.edgeScore);

  // Build Optimal 1-Add & 2-Add Stream Chain Plans
  const bestPlans: StreamChainPlan[] = [];
  const remAcq = team.remainingAcquisitionsThisWeek;
  const canAdd1 = remAcq === -1 || remAcq >= 1;
  const canAdd2 = remAcq === -1 || remAcq >= 2;

  const baseSim = simulateMatchup(data, {
    teamId,
    puntStats: opts?.puntStats,
    injuryOverrides: opts?.injuryOverrides,
    trials: 400,
    seed: 9901,
    nowMs,
  });

  if (canAdd1 && rankedFreeAgents.length > 0) {
    const top1 = rankedFreeAgents[0];
    const sim1 = simulateMatchup(data, {
      teamId,
      puntStats: opts?.puntStats,
      injuryOverrides: opts?.injuryOverrides,
      whatIfAddPlayerIds: [top1.player.id],
      whatIfDropPlayerIds: primaryDrop ? [primaryDrop.id] : [],
      trials: 400,
      seed: 9901,
      nowMs,
    });
    bestPlans.push({
      label: 'Best 1-Add Stream',
      addsUsed: 1,
      players: [top1],
      dropCandidate: primaryDrop,
      totalUsableStarts: top1.usableStartsAdded,
      totalExtraStarts: top1.extraStartsAdded,
      totalUpgradeStarts: top1.upgradeStartsCount,
      totalProjectedImpact: top1.projectedWeeklyImpact,
      projectedWinProbSwing: Number(((sim1.winProb - baseSim.winProb) * 100).toFixed(1)),
    });
  }

  // Evaluate 2-add non-overlapping sequential stream chain (Player A early -> Player B late)
  if (canAdd2 && rankedFreeAgents.length >= 2 && thisWeekSps.length >= 2) {
    const topPool = rankedFreeAgents.slice(0, 15);
    let bestPair: { a: StreamerCandidate; b: StreamerCandidate; starts: number; impact: number } | null = null;

    for (let i = 0; i < topPool.length; i++) {
      for (let j = 0; j < topPool.length; j++) {
        if (i === j) continue;
        const a = topPool[i];
        const b = topPool[j];
        if (a.usableScoringPeriods.length === 0 || b.usableScoringPeriods.length === 0) continue;
        const aFirst = a.usableScoringPeriods[0];
        const bLate = b.usableScoringPeriods.filter((sp) => sp > aFirst);
        if (bLate.length === 0) continue;
        // Split day: use A up through (bLate[0] - 1), then swap to B
        const splitSp = bLate[0];
        const aEarlyStarts = a.usableScoringPeriods.filter((sp) => sp < splitSp).length;
        const bLateStarts = bLate.length;
        if (aEarlyStarts === 0) continue;
        const totalStarts = aEarlyStarts + bLateStarts;
        const totalImpact =
          (a.projectedWeeklyImpact / Math.max(1, a.usableStartsAdded)) * aEarlyStarts +
          (b.projectedWeeklyImpact / Math.max(1, b.usableStartsAdded)) * bLateStarts;

        if (!bestPair || totalImpact > bestPair.impact + 0.5) {
          bestPair = { a, b, starts: totalStarts, impact: totalImpact };
        }
      }
    }

    if (bestPair && bestPair.impact > (rankedFreeAgents[0]?.projectedWeeklyImpact ?? 0) + 2) {
      const sim2 = simulateMatchup(data, {
        teamId,
        puntStats: opts?.puntStats,
        injuryOverrides: opts?.injuryOverrides,
        whatIfAddPlayerIds: [bestPair.a.player.id, bestPair.b.player.id],
        whatIfDropPlayerIds: primaryDrop ? [primaryDrop.id] : [],
        trials: 400,
        seed: 9901,
        nowMs,
      });
      bestPlans.push({
        label: 'Optimal 2-Add Stream Chain',
        addsUsed: 2,
        players: [bestPair.a, bestPair.b],
        dropCandidate: primaryDrop,
        totalUsableStarts: bestPair.starts,
        totalExtraStarts: Math.min(
          bestPair.starts,
          bestPair.a.extraStartsAdded + bestPair.b.extraStartsAdded
        ),
        totalUpgradeStarts: Math.max(
          0,
          bestPair.starts - (bestPair.a.extraStartsAdded + bestPair.b.extraStartsAdded)
        ),
        totalProjectedImpact: Number(bestPair.impact.toFixed(1)),
        projectedWinProbSwing: Number(((sim2.winProb - baseSim.winProb) * 100).toFixed(1)),
      });
    }
  }

  return {
    remainingAcquisitions: remAcq,
    thisWeekDays,
    nextWeekDays,
    rankedFreeAgents,
    bestPlans,
    dropCandidates: dropCandidates.slice(0, 5),
  };
}
