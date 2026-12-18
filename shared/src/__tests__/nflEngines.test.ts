import { describe, expect, it } from 'vitest';
import { getEmbeddedSleeperSnapshot } from '../nfl/nflClient';
import { auditNflLineup, optimizeNflLineup, simulateNflMatchup } from '../nfl/nflMatchupEngine';
import { convertNflToRedraftDemo, normalizeSleeperBundle } from '../nfl/nflNormalizer';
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
      weeklyProjPts: pts,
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
});
