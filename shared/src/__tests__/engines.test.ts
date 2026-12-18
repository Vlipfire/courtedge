import { describe, expect, it } from 'vitest';
import { auditDailyLineup, optimizeDailyLineup } from '../analytics/lineupEngine';
import { getRosterForScoringPeriod, simulateMatchup } from '../analytics/matchupEngine';
import { getGameMatchupFactor } from '../analytics/nbaMatchupFactors';
import { buildPlayoffScheduleReport } from '../analytics/playoffEngine';
import { simulateSeasonAndPlayoffs } from '../analytics/seasonSimEngine';
import { buildStreamingPlan } from '../analytics/streamingEngine';
import {
  buildLeaguePowerMatrix,
  buildReverseTradePackages,
  evaluateTrade,
  findBuyLowSellHigh,
} from '../analytics/tradeEngine';
import { applyValuations, computeFantasyPoints } from '../analytics/valuationEngine';
import { getEmbeddedSnapshotBundle } from '../espnBrowserClient';
import { convertToNineCatDemo, normalizeEspnBundle } from '../normalizer';
import type { NormalizedPlayer, NormalizedSettings } from '../types';

function loadLeague174724(nineCat = false) {
  const bundle = getEmbeddedSnapshotBundle();
  const base = normalizeEspnBundle(bundle, 'snapshot');
  return applyValuations(nineCat ? convertToNineCatDemo(base) : base, []);
}

describe('Normalizer & League 174724 Snapshot', () => {
  it('accurately parses League 174724 settings, non-contiguous teams, and 0 IR slots', () => {
    const data = loadLeague174724();
    expect(data.leagueId).toBe(174724);
    expect(data.settings.name).toBe('The Quest for Smaug');
    expect(data.settings.scoringFormat).toBe('H2H_POINTS');
    expect(data.settings.isPointsLeague).toBe(true);
    expect(data.teams.length).toBe(8);
    expect(data.teams.map((t) => t.id).sort((a, b) => a - b)).toEqual([
      1, 3, 4, 5, 6, 7, 8, 10,
    ]);
    expect(data.settings.activeSlots).toEqual([0, 1, 2, 3, 4, 11]);
    expect(data.settings.irSlotCount).toBe(0);
    expect(data.freeAgents.length).toBe(100);
    expect(data.settings.playoffMatchupPeriods).toEqual([22, 23, 24]);
  });
});

describe('Valuation Engine (Points + 9-Cat Punt)', () => {
  it('computes exact custom League 174724 fantasy points (+2 STL, +1.5 BLK, -0.5 FGA/FTA)', () => {
    const data = loadLeague174724();
    const pts = computeFantasyPoints(
      {
        '0': 20, // +20
        '6': 10, // +10
        '3': 5, // +5
        '2': 2, // +4
        '1': 2, // +3
        '11': 3, // -3
        '13': 8, // +8
        '14': 16, // -8
        '15': 4, // +4
        '16': 4, // -2
      },
      data.settings.scoringWeights
    );
    expect(pts).toBeCloseTo(41, 2);
  });

  it('recalculates Z-scores when punting a category in 9-Cat mode', () => {
    const bundle = getEmbeddedSnapshotBundle();
    const base = convertToNineCatDemo(normalizeEspnBundle(bundle, 'snapshot'));
    const noPunt = applyValuations(structuredClone(base), []);
    const puntFT = applyValuations(structuredClone(base), ['20']);
    const pNoPunt = noPunt.teams[0].roster[0];
    const pPunt = puntFT.teams[0].roster[0];
    expect(pNoPunt.zScoresByStat['20']).toBeDefined();
    expect(pNoPunt.zScoreTotal).not.toBe(pPunt.zScoreTotal);
  });
});

describe('Exact Bipartite Lineup Optimizer & Audit', () => {
  it('solves dual-eligible slot assignment where greedy fails', () => {
    const settings: NormalizedSettings = {
      name: 'Test',
      size: 8,
      scoringFormat: 'H2H_POINTS',
      isPointsLeague: true,
      scoringCategories: [],
      scoringWeights: {},
      lineupSlotCounts: { 0: 1, 1: 1 },
      activeSlots: [0, 1], // PG, SG
      benchSlotCount: 1,
      irSlotCount: 0,
      matchupAcquisitionLimit: 1,
      matchupLimitPerScoringPeriod: false,
      seasonAcquisitionLimit: -1,
      faab: false,
      regSeasonMatchupCount: 21,
      playoffTeamCount: 6,
      playoffMatchupPeriodLength: 1,
      matchupPeriods: {},
      playoffMatchupPeriods: [],
    };
    const mkPlayer = (id: number, slots: number[], fpg: number): NormalizedPlayer => ({
      id,
      fullName: `P${id}`,
      proTeamId: 1,
      proTeamAbbrev: 'ATL',
      defaultPositionId: 1,
      position: 'PG',
      eligibleSlots: slots,
      lineupSlotId: 12,
      injuryStatus: 'ACTIVE',
      injured: false,
      playProbability: 1,
      percentOwned: 90,
      percentChange: 0,
      onTeamId: 1,
      status: 'ONTEAM',
      splits: {
        season: {},
        seasonGP: 10,
        last7: {},
        last7GP: 3,
        last15: {},
        last15GP: 6,
        last30: {},
        last30GP: 10,
        projected: {},
        blended: {},
      },
      blendedFPG: fpg,
      seasonFPG: fpg,
      last7FPG: fpg,
      last15FPG: fpg,
      projectedFPG: fpg,
      leagueScoringEdge: 0,
      trendDelta: 0,
      zScoreTotal: 0,
      zScoresByStat: {},
      vorp: 0,
      rank: id,
      volatilityPct: 0.32,
      consistencyTier: 'BALANCED',
    });
    // P1 is PG/SG (50 FPG), P2 is PG-only (40 FPG). Greedy PG->P1 would leave SG empty!
    const roster = [mkPlayer(1, [0, 1], 50), mkPlayer(2, [0], 40)];
    const proSchedule = {
      1: { 58: [{ id: 1, scoringPeriodId: 58, date: 0, homeProTeamId: 1, awayProTeamId: 2, statsOfficial: false }] },
    };
    const opt = optimizeDailyLineup(roster, 58, settings, proSchedule);
    expect(opt.activeStartsCount).toBe(2);
    expect(opt.totalProjectedValue).toBeCloseTo(90, 1);
  });

  it('never emits IR stash alerts for League 174724 (0 IR slots)', () => {
    const data = loadLeague174724();
    for (const t of data.teams) {
      const audit = auditDailyLineup(t.id, data);
      expect(audit.alerts.some((a) => a.id.includes('ir'))).toBe(false);
    }
  });
});

describe('Matchup Simulator, Streaming, Trade & Playoff Engines', () => {
  const BEFORE_SP58_TIPOFF_MS = Date.parse('2026-12-16T18:00:00Z');
  const AFTER_SP58_TIPOFF_MS = Date.parse('2026-12-17T03:30:00Z');

  it('produces bounded deterministic Monte Carlo win probabilities and starts at Now (Actual)', () => {
    const data = loadLeague174724();
    const sim1 = simulateMatchup(data, {
      teamId: 1,
      trials: 500,
      seed: 42,
      nowMs: BEFORE_SP58_TIPOFF_MS,
    });
    const sim2 = simulateMatchup(data, {
      teamId: 1,
      trials: 500,
      seed: 42,
      nowMs: BEFORE_SP58_TIPOFF_MS,
    });
    expect(sim1.winProb).toBe(sim2.winProb);
    expect(sim1.winProb + sim1.tieProb + sim1.lossProb).toBeCloseTo(1, 2);
    expect(sim1.dailyTrajectory[0].label).toBe('Now (Actual)');
    expect(sim1.dailyTrajectory[0].isAnchor).toBe(true);
    expect(sim1.dailyTrajectory[0].myCumulativeProj).toBe(sim1.myCurrentScore);
    expect(sim1.myTodayRemainingProj).toBeGreaterThan(0);
    expect(sim1.myProjectedScore).toBeCloseTo(
      sim1.myCurrentScore + sim1.myTodayRemainingProj + sim1.myFutureDaysProj,
      0
    );
  });

  it('never double-counts today or suggests past games once SP 58 has tipped off', () => {
    const data = loadLeague174724();
    const simAfter = simulateMatchup(data, {
      teamId: 1,
      trials: 200,
      seed: 42,
      nowMs: AFTER_SP58_TIPOFF_MS,
    });
    expect(simAfter.myTodayRemainingProj).toBe(0);
    expect(simAfter.oppTodayRemainingProj).toBe(0);

    const planAfter = buildStreamingPlan(1, data, { nowMs: AFTER_SP58_TIPOFF_MS });
    for (const c of planAfter.rankedFreeAgents) {
      expect(c.gameScoringPeriods).not.toContain(58);
      expect(c.usableScoringPeriods).not.toContain(58);
    }
  });

  it('excludes today (spNow) for WAIVERS players and separates extraStartsAdded from upgradeStartsCount', () => {
    const data = loadLeague174724();
    // Mark first FA who plays on SP 58 as WAIVERS
    const sp58Fa = data.freeAgents.find(
      (fa) => (data.proSchedule[fa.proTeamId]?.[58]?.length ?? 0) > 0
    );
    expect(sp58Fa).toBeDefined();
    sp58Fa!.status = 'WAIVERS';

    const plan = buildStreamingPlan(1, data, { nowMs: BEFORE_SP58_TIPOFF_MS });
    const waiverCand = plan.rankedFreeAgents.find((c) => c.player.id === sp58Fa!.id);
    if (waiverCand) {
      expect(waiverCand.gameScoringPeriods).not.toContain(58);
    }
    expect(plan.thisWeekDays.length).toBeGreaterThan(0);
    expect(plan.rankedFreeAgents.length).toBeGreaterThan(0);
    for (const c of plan.rankedFreeAgents) {
      expect(c.extraStartsAdded + c.upgradeStartsCount).toBe(c.usableStartsAdded);
      expect(c.gameDateLabels.length).toBe(c.totalRemainingGames);
    }
    expect(plan.dropCandidates.length).toBeGreaterThan(0);
  });

  it('applies waiver replacement-level adjustment on 2-for-1 trades and grades 30 NBA playoff schedules', () => {
    const data = loadLeague174724();
    const playoffs = buildPlayoffScheduleReport(data);
    expect(playoffs.nbaTeams.length).toBe(30);
    expect(playoffs.fantasyReadiness.length).toBe(8);

    const t1 = data.teams[0];
    const t2 = data.teams[1];
    const evalRes = evaluateTrade(data, playoffs, {
      myTeamId: t1.id,
      partnerTeamId: t2.id,
      myOutgoingIds: [t1.roster[0].id, t1.roster[1].id],
      myIncomingIds: [t2.roster[0].id],
    });
    expect(evalRes.replacementPlayersAddedToMe.length).toBe(1);
    expect(evalRes.opponentAcceptanceScore).toBeGreaterThanOrEqual(5);
    expect(evalRes.opponentAcceptanceScore).toBeLessThanOrEqual(98);
    expect(Object.keys(evalRes.playoffWeekDeltas).length).toBe(3);
    expect(buildLeaguePowerMatrix(data).length).toBe(8);
    expect(Array.isArray(findBuyLowSellHigh(data))).toBe(true);

    // Custom replacement ID test
    const customFa = data.freeAgents[5];
    const customEval = evaluateTrade(data, playoffs, {
      myTeamId: t1.id,
      partnerTeamId: t2.id,
      myOutgoingIds: [t1.roster[0].id, t1.roster[1].id],
      myIncomingIds: [t2.roster[0].id],
      customReplacementIds: [customFa.id],
    });
    expect(customEval.replacementPlayersAddedToMe[0].id).toBe(customFa.id);

    // Reverse trade package builder
    const pkgs = buildReverseTradePackages(t1.id, t2.roster[0].id, t2.id, data, playoffs);
    expect(Array.isArray(pkgs)).toBe(true);
  });

  it('produces valid matchup margin histogram, percentiles, and full-season playoff bracket Monte Carlo odds', () => {
    const data = loadLeague174724();
    const sim = simulateMatchup(data, {
      teamId: 1,
      trials: 1000,
      seed: 123,
      nowMs: BEFORE_SP58_TIPOFF_MS,
      volatilityMultiplier: 1.25,
    });
    expect(sim.myFloor).toBeLessThanOrEqual(sim.myMedian);
    expect(sim.myMedian).toBeLessThanOrEqual(sim.myCeiling);
    expect(sim.marginHistogram.length).toBeGreaterThan(5);
    expect(sim.blowoutWinProb).toBeGreaterThanOrEqual(0);
    expect(sim.blowoutWinProb).toBeLessThanOrEqual(1);

    const season1 = simulateSeasonAndPlayoffs(data, { trials: 1000, seed: 777 });
    const season2 = simulateSeasonAndPlayoffs(data, { trials: 1000, seed: 777 });
    expect(season1.teams.length).toBe(8);
    expect(season1.teams[0].champProb).toBe(season2.teams[0].champProb);
    const totalChamp = season1.teams.reduce((s, t) => s + t.champProb, 0);
    expect(totalChamp).toBeCloseTo(1.0, 1);
    const avgPlayoff = season1.teams.reduce((s, t) => s + t.playoffProb, 0) / 8;
    expect(avgPlayoff).toBeCloseTo(0.75, 1);
  });

  it('applies dated scheduledMoves and per-day dailyLineupOverrides in Week Planner simulation', () => {
    const data = loadLeague174724();
    const t1 = data.teams[0];
    const dropP = t1.roster[t1.roster.length - 1];
    const fa1 = data.freeAgents[0];
    const fa2 = data.freeAgents[1];

    const moves = [
      { id: 'm1', effectiveSp: 59, addPlayerId: fa1.id, dropPlayerId: dropP.id },
      { id: 'm2', effectiveSp: 61, addPlayerId: fa2.id, dropPlayerId: fa1.id },
    ];
    const r58 = getRosterForScoringPeriod(t1.roster, data.freeAgents, 58, moves);
    const r59 = getRosterForScoringPeriod(t1.roster, data.freeAgents, 59, moves);
    const r61 = getRosterForScoringPeriod(t1.roster, data.freeAgents, 61, moves);

    expect(r58.some((p) => p.id === dropP.id)).toBe(true);
    expect(r58.some((p) => p.id === fa1.id)).toBe(false);
    expect(r59.some((p) => p.id === fa1.id)).toBe(true);
    expect(r59.some((p) => p.id === dropP.id)).toBe(false);
    expect(r61.some((p) => p.id === fa2.id)).toBe(true);
    expect(r61.some((p) => p.id === fa1.id)).toBe(false);

    // Custom empty lineup on SP 58 must lower projected score compared to optimal
    const baseSim = simulateMatchup(data, {
      teamId: t1.id,
      trials: 400,
      seed: 99,
      nowMs: BEFORE_SP58_TIPOFF_MS,
    });
    const benchedSim = simulateMatchup(data, {
      teamId: t1.id,
      trials: 400,
      seed: 99,
      nowMs: BEFORE_SP58_TIPOFF_MS,
      dailyLineupOverrides: { 58: [null, null, null, null, null, null] },
    });
    expect(benchedSim.myProjectedScore).toBeLessThan(baseSim.myProjectedScore);
    expect(benchedSim.myRemainingStarts).toBeLessThan(baseSim.myRemainingStarts);

    // Opponent extra streams must increase oppProjectedScore & reduce/equal my winProb
    const oppStreamSim = simulateMatchup(data, {
      teamId: t1.id,
      trials: 400,
      seed: 99,
      nowMs: BEFORE_SP58_TIPOFF_MS,
      opponentExtraStreams: 3,
    });
    expect(oppStreamSim.oppProjectedScore).toBeGreaterThan(baseSim.oppProjectedScore);
    expect(oppStreamSim.oppRemainingStarts).toBe(baseSim.oppRemainingStarts + 3);

    // Per-player volatility & matchup factor checks
    expect(t1.roster[0].volatilityPct).toBeGreaterThanOrEqual(0.22);
    expect(['IRONMAN', 'BALANCED', 'BOOM_BUST']).toContain(t1.roster[0].consistencyTier);
    const mf = getGameMatchupFactor(27, 58, data.proSchedule); // WAS
    expect(mf.multiplier).toBeGreaterThan(0.85);
  });
});
