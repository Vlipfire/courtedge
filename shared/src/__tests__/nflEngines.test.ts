import { describe, expect, it } from 'vitest';
import { getEmbeddedSleeperSnapshot, parseFantasyCalcMarket } from '../nfl/nflClient';
import { auditNflLineup, optimizeNflLineup, simulateNflMatchup } from '../nfl/nflMatchupEngine';
import {
  convertNflToRedraftDemo,
  normalizeSleeperBundle,
  scoreSleeperStatLine,
} from '../nfl/nflNormalizer';
import { buildNflRosterAudit } from '../nfl/nflRosterAuditEngine';
import {
  buildByeWeekConflictMatrix,
  parseCustomMarketValuesCsv,
  ROOKIE_2027_TIER_BOARD,
} from '../nfl/nflRookieBoard';
import { evaluateNflTrade } from '../nfl/nflTradeEngine';
import type { NflNormalizedPlayer } from '../nfl/nflTypes';
import { applyNflValuations } from '../nfl/nflValuationEngine';
import { buildNflWaiverReport } from '../nfl/nflWaiverEngine';

function loadDurinsFolk(redraft = false) {
  const base = normalizeSleeperBundle(getEmbeddedSleeperSnapshot(), 'snapshot');
  return applyNflValuations(redraft ? convertNflToRedraftDemo(base) : base);
}

describe('Sleeper Dynasty League 1334763363342774272 (Durin\'s Folk)', () => {
  it('accurately parses 10 teams, 1QB + 3 FLEX, 1.5 PPR TEP, 5pt Pass TD, $250 FAAB, 4 Taxi, 0 IR', () => {
    const data = loadDurinsFolk();
    expect(data.name).toBe("Durin's Folk");
    expect(data.mode).toBe('DYNASTY');
    expect(data.teams.length).toBe(10);
    expect(data.isSuperflex).toBe(false);
    expect(data.ppr).toBe(1.0);
    expect(data.tePremium).toBe(0.5);
    expect(data.passTdPts).toBe(5);
    expect(data.faabBudget).toBe(250);
    expect(data.irSlots).toBe(0);
    expect(data.taxiSlots).toBe(4);
    expect(data.starterSlots.filter((s) => s === 'FLEX').length).toBe(3);
    // All 10 teams should have reconstructed 2027-2029 rookie picks
    const totalPicks = data.teams.reduce((s, t) => s + t.picks.length, 0);
    expect(totalPicks).toBe(10 * 3 * 4);
  });

  it('values Early 1st > Mid 1st > Late 1st and 2027 > 2028 > 2029 picks', () => {
    const data = loadDurinsFolk();
    const allPicks = data.teams.flatMap((t) => t.picks);
    const early27 = allPicks.find((p) => p.season === 2027 && p.round === 1 && p.tier === 'EARLY');
    const mid27 = allPicks.find((p) => p.season === 2027 && p.round === 1 && p.tier === 'MID');
    const late27 = allPicks.find((p) => p.season === 2027 && p.round === 1 && p.tier === 'LATE');
    const early28 = allPicks.find((p) => p.season === 2028 && p.round === 1 && p.tier === 'EARLY');
    expect(early27 && mid27 && late27 && early28).toBeTruthy();
    expect(early27!.dynastyValue).toBeGreaterThan(mid27!.dynastyValue);
    expect(mid27!.dynastyValue).toBeGreaterThan(late27!.dynastyValue);
    expect(early27!.dynastyValue).toBeGreaterThan(early28!.dynastyValue);
  });

  it('boosts QB dynasty value in Superflex mode vs 1QB mode', () => {
    const oneQb = loadDurinsFolk();
    const sfRaw = normalizeSleeperBundle(getEmbeddedSleeperSnapshot(), 'snapshot');
    sfRaw.isSuperflex = true;
    const sf = applyNflValuations(sfRaw);
    const qbOne = oneQb.teams.flatMap((t) => t.players).find((p) => p.position === 'QB' && p.searchRank < 80);
    const qbSf = sf.teams.flatMap((t) => t.players).find((p) => p.id === qbOne?.id);
    expect(qbOne && qbSf).toBeTruthy();
    expect(qbSf!.dynastyValue).toBeGreaterThan(qbOne!.dynastyValue);
  });

  it('classifies Contender/Retool/Rebuilder and never emits IR alerts for 0-IR Durin\'s Folk', () => {
    const data = loadDurinsFolk();
    const audit = buildNflRosterAudit(data.teams[0].rosterId, data);
    expect(audit.powerMatrix.length).toBe(10);
    expect(['CONTENDER', 'RETOOL', 'REBUILDER']).toContain(audit.tier);
    for (const t of data.teams) {
      const la = auditNflLineup(t.rosterId, data);
      expect(la.alerts.some((a) => a.id.includes('nfl-ir'))).toBe(false);
    }
  });

  it('evaluates multi-asset player + pick trades and applies stud consolidation premium', () => {
    const data = loadDurinsFolk();
    const audit = buildNflRosterAudit(data.teams[0].rosterId, data);
    const t1 = data.teams[0];
    const t2 = data.teams[1];
    const res = evaluateNflTrade(data, audit, {
      myRosterId: t1.rosterId,
      partnerRosterId: t2.rosterId,
      myOutgoingPlayerIds: [t1.players[0].id],
      myIncomingPlayerIds: [t2.players[0].id, t2.players[1].id],
      myOutgoingPickIds: [],
      myIncomingPickIds: t2.picks[0] ? [t2.picks[0].id] : [],
    });
    expect(res.studPremiumNote).not.toBeNull();
    expect(typeof res.dynastyDelta).toBe('number');
  });

  it('optimizes NFL FLEX/SUPER_FLEX slots exactly and runs deterministic Monte Carlo', () => {
    const mk = (id: string, pos: 'QB' | 'RB' | 'WR', pts: number): NflNormalizedPlayer => ({
      id,
      fullName: id,
      position: pos,
      team: 'KC',
      age: 24,
      yearsExp: 2,
      injuryStatus: 'ACTIVE',
      playProbability: 1,
      depthOrder: 1,
      searchRank: 20,
      isStarter: false,
      isIR: false,
      isTaxi: false,
      ownerRosterId: 1,
      trendingAdds: 0,
      healthyWeeklyProjPts: pts,
      weeklyProjPts: pts,
      seasonFpts: pts * 10,
      gamesPlayed: 10,
      seasonPpg: pts,
      trend30Day: 0,
      projSource: 'sleeper',
      valueSource: 'model',
      winNowValue: 700,
      dynastyValue: 6000,
      ageCurveTier: 'PRIME',
      rankDynasty: 10,
      rankRedraft: 10,
    });
    const opt = optimizeNflLineup(
      [mk('qb1', 'QB', 24), mk('qb2', 'QB', 19), mk('rb1', 'RB', 18)],
      ['QB', 'RB', 'SUPER_FLEX']
    );
    expect(opt.totalPts).toBeCloseTo(61, 1);

    const data = loadDurinsFolk();
    const sim1 = simulateNflMatchup(data.teams[0].rosterId, data, { trials: 300, seed: 77 });
    const sim2 = simulateNflMatchup(data.teams[0].rosterId, data, { trials: 300, seed: 77 });
    expect(sim1.winProb).toBe(sim2.winProb);
    expect(sim1.winProb + sim1.tieProb + sim1.lossProb).toBeCloseTo(1, 2);
  });

  it('excludes rostered players from waivers and scales FAAB bids to $250 budget', () => {
    const data = loadDurinsFolk();
    const rosteredIds = new Set(data.teams.flatMap((t) => t.players.map((p) => p.id)));
    const report = buildNflWaiverReport(data.teams[0].rosterId, data);
    expect(report.faabBudget).toBe(250);
    expect(report.dynastyStashes.length).toBeGreaterThan(0);
    for (const s of report.dynastyStashes) {
      expect(rosteredIds.has(s.player.id)).toBe(false);
      expect(s.recommendedFaabDollars).toBeLessThanOrEqual(report.faabRemaining);
    }
  });

  it('parses custom KTC/FantasyCalc CSV overrides, builds Bye-Week Matrix, and exposes 2027 Rookie Board', () => {
    const base = normalizeSleeperBundle(getEmbeddedSleeperSnapshot(), 'snapshot');
    const targetName = base.teams[0].players[0].fullName;
    const custom = parseCustomMarketValuesCsv(`Player,Value\n${targetName},9450\nFake Guy,1200`);
    expect(custom[targetName.toLowerCase()]).toBe(9450);

    const valued = applyNflValuations(base, custom);
    expect(valued.teams[0].players[0].dynastyValue).toBe(9450);

    const byeMatrix = buildByeWeekConflictMatrix(valued.teams[0]);
    expect(byeMatrix.length).toBeGreaterThan(0);
    expect(ROOKIE_2027_TIER_BOARD.length).toBeGreaterThanOrEqual(4);
  });

  it('scores Sleeper stat lines using exact custom league rules without double-counting TEP', () => {
    const scoring = {
      pass_yd: 0.04,
      pass_td: 5,
      pass_int: -2,
      rec: 1,
      rec_yd: 0.1,
      rec_td: 6,
      bonus_rec_te: 0.5,
      sack: 1,
      int: 2,
      pts_allow_21_27: 2,
    };
    // QB: 250 pass yds (10) + 2 pass TDs (10) + 1 INT (-2) = 18.0
    expect(
      scoreSleeperStatLine({ pass_yd: 250, pass_td: 2, pass_int: 1 }, scoring, 'QB')
    ).toBeCloseTo(18.0, 2);
    // TE with Sleeper-populated bonus_rec_te: 6 rec (6) + 60 yds (6) + 1 TD (6) + bonus_rec_te 6 (3) = 21.0
    expect(
      scoreSleeperStatLine({ rec: 6, rec_yd: 60, rec_td: 1, bonus_rec_te: 6 }, scoring, 'TE')
    ).toBeCloseTo(21.0, 2);
    // TE without bonus_rec_te key falls back to rec * 0.5 -> still 21.0
    expect(
      scoreSleeperStatLine({ rec: 6, rec_yd: 60, rec_td: 1 }, scoring, 'TE')
    ).toBeCloseTo(21.0, 2);
    // DEF: 3 sacks (3) + 1 int (2) + pts_allow_21_27 (2) = 7.0
    expect(
      scoreSleeperStatLine({ sack: 3, int: 1, pts_allow_21_27: 1 }, scoring, 'DEF')
    ).toBeCloseTo(7.0, 2);
  });

  it('eliminates depthOrder penalties, ceiling ties, and 1QB inflation in valuation', () => {
    const data = loadDurinsFolk();
    const all = [...data.teams.flatMap((t) => t.players), ...data.freeAgents];
    const gibbs = all.find((p) => p.fullName === 'Jahmyr Gibbs');
    const bijan = all.find((p) => p.fullName === 'Bijan Robinson');
    const allen = all.find((p) => p.fullName === 'Josh Allen');
    expect(gibbs && bijan && allen).toBeTruthy();
    // Gibbs (r: 1, d: 3) must NOT be penalized vs Bijan (r: 1, d: 1) by noisy depthOrder
    expect(gibbs!.dynastyValue).toBe(bijan!.dynastyValue);
    expect(gibbs!.rankDynasty).toBeLessThanOrEqual(10);
    // In 1QB, Josh Allen should NOT be valued higher than #1 RB Jahmyr Gibbs
    expect(allen!.dynastyValue).toBeLessThan(gibbs!.dynastyValue);
    // No mass ceiling ties at 9999 or 10000
    const atCap = all.filter((p) => p.dynastyValue >= 9999);
    expect(atCap.length).toBeLessThanOrEqual(2);
  });

  it('maps FantasyCalc players and picks proportionally and handles redraftValue === 0 gracefully', () => {
    const base = normalizeSleeperBundle(getEmbeddedSleeperSnapshot(), 'snapshot');
    const allBefore = [...base.teams.flatMap((t) => t.players), ...base.freeAgents];
    const gibbs = allBefore.find((p) => p.fullName === 'Jahmyr Gibbs')!;
    const puka = allBefore.find((p) => p.fullName === 'Puka Nacua')!;
    const bowers = allBefore.find((p) => p.fullName === 'Brock Bowers')!;

    base.fantasyCalc = parseFantasyCalcMarket(
      [
        {
          player: { name: 'Jahmyr Gibbs', sleeperId: gibbs.id, position: 'RB', maybeAge: 24, maybeTeam: 'DET' },
          value: 11893,
          redraftValue: 10292,
          overallRank: 1,
          positionRank: 1,
          trend30Day: 646,
        },
        {
          player: { name: 'Puka Nacua', sleeperId: puka.id, position: 'WR', maybeAge: 25, maybeTeam: 'LAR' },
          value: 5860,
          redraftValue: 0,
          overallRank: 12,
          positionRank: 5,
          trend30Day: -120,
        },
        {
          player: { name: 'Brock Bowers', sleeperId: bowers.id, position: 'TE', maybeAge: 24, maybeTeam: 'LV' },
          value: 6894,
          redraftValue: 6476,
          overallRank: 7,
          positionRank: 1,
          trend30Day: 210,
        },
        {
          player: { name: '2027 1st (Early)', sleeperId: 'FP_2027_early_0', position: 'PICK' },
          value: 4892,
        },
        {
          player: { name: '2027 1st (Mid)', sleeperId: 'FP_2027_mid_0', position: 'PICK' },
          value: 3221,
        },
        {
          player: { name: '2027 1st (Late)', sleeperId: 'FP_2027_late_0', position: 'PICK' },
          value: 2540,
        },
      ],
      { numQbs: 1, numTeams: 10, ppr: 1 }
    );

    const valued = applyNflValuations(base);
    expect(valued.valuationSource).toBe('fantasycalc');
    const allAfter = [...valued.teams.flatMap((t) => t.players), ...valued.freeAgents];
    const gAfter = allAfter.find((p) => p.id === gibbs.id)!;
    const pAfter = allAfter.find((p) => p.id === puka.id)!;
    const bAfter = allAfter.find((p) => p.id === bowers.id)!;

    expect(gAfter.dynastyValue).toBeLessThanOrEqual(10000);
    expect(gAfter.trend30Day).toBe(646);
    // Puka Nacua had redraftValue: 0 in FantasyCalc, must NOT collapse to 0 winNowValue
    expect(pAfter.winNowValue).toBeGreaterThan(100);
    // Bowers gets +0.5 TEP boost over raw FantasyCalc ratio
    expect(bAfter.dynastyValue).toBeGreaterThan(Math.round((6894 / 11893) * 10000));
  });

  it('restores healthyWeeklyProjPts on IN override and computes winNowScore from legal starters', () => {
    const data = loadDurinsFolk();
    const team = data.teams[0];
    const outPlayer = {
      ...team.players[0],
      id: 'test-out-qb',
      position: 'QB' as const,
      injuryStatus: 'OUT',
      playProbability: 0,
      healthyWeeklyProjPts: 24.5,
      weeklyProjPts: 0,
    };
    const optOut = optimizeNflLineup([outPlayer], ['QB']);
    expect(optOut.totalPts).toBe(0);
    const optIn = optimizeNflLineup([outPlayer], ['QB'], { 'test-out-qb': 'IN' });
    expect(optIn.totalPts).toBeCloseTo(24.5, 1);

    // Adding 4 backup QBs to a 1QB team must NOT inflate winNowScore
    const auditBefore = buildNflRosterAudit(team.rosterId, data);
    const rowBefore = auditBefore.powerMatrix.find((r) => r.rosterId === team.rosterId)!;
    const extraQbs: NflNormalizedPlayer[] = [1, 2, 3, 4].map((i) => ({
      ...team.players[0],
      id: `bench-qb-${i}`,
      fullName: `Bench QB ${i}`,
      position: 'QB',
      healthyWeeklyProjPts: 15.0,
      weeklyProjPts: 15.0,
      playProbability: 1,
      isIR: false,
      isTaxi: false,
      winNowValue: 500,
    }));
    team.players.push(...extraQbs);
    const auditAfter = buildNflRosterAudit(team.rosterId, data);
    const rowAfter = auditAfter.powerMatrix.find((r) => r.rosterId === team.rosterId)!;
    expect(rowAfter.winNowScore).toBeCloseTo(rowBefore.winNowScore, 1);
  });

  it('anchors NFL Monte Carlo to live/completed scores and excludes finished games', () => {
    const data = loadDurinsFolk();
    const matchup = data.matchups.find((m) => m.sides.length === 2);
    expect(matchup).toBeTruthy();
    const mySide = matchup!.sides[0];
    const oppSide = matchup!.sides[1];
    // Simulate Monday Night Football with all games already final and my team leading 155 - 102
    mySide.points = 155;
    oppSide.points = 102;
    data.scoreboard = data.teams
      .flatMap((t) => t.players.map((p) => p.team))
      .filter((t, i, arr) => t && t !== 'FA' && arr.indexOf(t) === i)
      .map((abbrev, idx) => ({
        id: `nfl-final-${idx}`,
        date: new Date().toISOString(),
        shortName: `${abbrev} @ OPP`,
        statusState: 'post' as const,
        statusDetail: 'Final',
        homeAbbrev: abbrev,
        homeScore: '24',
        awayAbbrev: 'OPP',
        awayScore: '17',
        minutesLeft: 0,
        scoreDiff: 7,
      }));

    const sim = simulateNflMatchup(mySide.rosterId, data, { trials: 300, seed: 99 });
    expect(sim.myCurrentPts).toBe(155);
    expect(sim.oppCurrentPts).toBe(102);
    expect(sim.myProjectedPts).toBe(155);
    expect(sim.oppProjectedPts).toBe(102);
    expect(sim.winProb).toBe(1);
  });
});
