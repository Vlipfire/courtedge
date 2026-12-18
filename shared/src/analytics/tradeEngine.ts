import { SLOT_MAP } from '../constants';
import type {
  BuyLowSellHighCandidate,
  NormalizedLeagueData,
  NormalizedPlayer,
  PlayoffScheduleReport,
  ReverseTradePackage,
  TeamPowerRow,
  TradeEvaluationResult,
  TradeSuggestion,
} from '../types';
import { simulateMatchup } from './matchupEngine';
import { simulateSeasonAndPlayoffs } from './seasonSimEngine';
import { getPlayerValue } from './valuationEngine';

export function evaluateTrade(
  data: NormalizedLeagueData,
  playoffReport: PlayoffScheduleReport,
  params: {
    myTeamId: number;
    partnerTeamId: number;
    myOutgoingIds: number[];
    myIncomingIds: number[];
    customReplacementIds?: number[];
    includeMonteCarloImpact?: boolean;
  }
): TradeEvaluationResult {
  const myTeam = data.teams.find((t) => t.id === params.myTeamId);
  const partnerTeam = data.teams.find((t) => t.id === params.partnerTeamId);

  const myOutgoing = (myTeam?.roster ?? []).filter((p) =>
    params.myOutgoingIds.includes(p.id)
  );
  const myIncoming = (partnerTeam?.roster ?? []).filter((p) =>
    params.myIncomingIds.includes(p.id)
  );

  const settings = data.settings;
  // Replacement-level adjustment for uneven trades (e.g. 2-for-1), honoring custom FA picks
  const topReplacements = [...data.freeAgents]
    .filter((p) => p.playProbability > 0)
    .sort((a, b) => getPlayerValue(b, settings) - getPlayerValue(a, settings));

  const customFAs = (params.customReplacementIds ?? [])
    .map((id) => data.freeAgents.find((p) => p.id === id))
    .filter((p): p is NormalizedPlayer => Boolean(p));

  const pickReplacements = (count: number, preferCustom: boolean): NormalizedPlayer[] => {
    const out: NormalizedPlayer[] = [];
    const used = new Set<number>();
    if (preferCustom) {
      for (const p of customFAs) {
        if (out.length < count && !used.has(p.id)) {
          out.push(p);
          used.add(p.id);
        }
      }
    }
    for (const p of topReplacements) {
      if (out.length < count && !used.has(p.id)) {
        out.push(p);
        used.add(p.id);
      }
    }
    return out;
  };

  const diffCount = myOutgoing.length - myIncoming.length;
  const replacementPlayersAddedToMe: NormalizedPlayer[] =
    diffCount > 0 ? pickReplacements(diffCount, true) : [];
  const replacementPlayersAddedToPartner: NormalizedPlayer[] =
    diffCount < 0 ? pickReplacements(Math.abs(diffCount), false) : [];

  const sumVal = (arr: NormalizedPlayer[]) =>
    arr.reduce((s, p) => s + getPlayerValue(p, settings), 0);

  const myNewTotal = sumVal(myIncoming) + sumVal(replacementPlayersAddedToMe);
  const myOldTotal = sumVal(myOutgoing) + sumVal(replacementPlayersAddedToPartner);
  const netValueDelta = Number((myNewTotal - myOldTotal).toFixed(2));
  const denom = Math.max(1, Math.abs(myOldTotal));
  const netValueDeltaPct = Number(((netValueDelta / denom) * 100).toFixed(1));

  // Multi-window FP/G comparison (Season vs Last 15 vs Blended)
  const sumField = (arr: NormalizedPlayer[], fn: (p: NormalizedPlayer) => number) =>
    arr.reduce((s, p) => s + fn(p), 0);
  const seasonDelta = Number(
    (
      sumField([...myIncoming, ...replacementPlayersAddedToMe], (p) => p.seasonFPG) -
      sumField([...myOutgoing, ...replacementPlayersAddedToPartner], (p) => p.seasonFPG)
    ).toFixed(2)
  );
  const last15Delta = Number(
    (
      sumField([...myIncoming, ...replacementPlayersAddedToMe], (p) => p.last15FPG || p.seasonFPG) -
      sumField([...myOutgoing, ...replacementPlayersAddedToPartner], (p) => p.last15FPG || p.seasonFPG)
    ).toFixed(2)
  );
  const blendedDelta = Number(
    (
      sumField([...myIncoming, ...replacementPlayersAddedToMe], (p) => p.blendedFPG) -
      sumField([...myOutgoing, ...replacementPlayersAddedToPartner], (p) => p.blendedFPG)
    ).toFixed(2)
  );

  let verdict: TradeEvaluationResult['verdict'] = 'FAIR';
  const thresholdStrong = settings.isPointsLeague ? 6 : 1.5;
  const thresholdSlight = settings.isPointsLeague ? 2 : 0.5;
  if (netValueDelta >= thresholdStrong) verdict = 'STRONG_WIN';
  else if (netValueDelta >= thresholdSlight) verdict = 'SLIGHT_WIN';
  else if (netValueDelta <= -thresholdStrong) verdict = 'STRONG_LOSS';
  else if (netValueDelta <= -thresholdSlight) verdict = 'SLIGHT_LOSS';

  // Playoff games delta (total + week-by-week)
  const proRowMap = new Map(playoffReport.nbaTeams.map((t) => [t.proTeamId, t]));
  const sumPlayoff = (arr: NormalizedPlayer[]) =>
    arr.reduce((s, p) => s + (proRowMap.get(p.proTeamId)?.totalPlayoffGames ?? 0), 0);
  const playoffGamesDelta = sumPlayoff(myIncoming) - sumPlayoff(myOutgoing);
  const playoffWeekDeltas: Record<number, number> = {};
  for (const w of playoffReport.playoffWeeks) {
    const inW = myIncoming.reduce(
      (s, p) => s + (proRowMap.get(p.proTeamId)?.gamesByWeek[w] ?? 0),
      0
    );
    const outW = myOutgoing.reduce(
      (s, p) => s + (proRowMap.get(p.proTeamId)?.gamesByWeek[w] ?? 0),
      0
    );
    playoffWeekDeltas[w] = inW - outW;
  }

  // Positional depth warnings for my post-trade roster
  const positionalWarnings: string[] = [];
  if (myTeam) {
    const outSet = new Set(params.myOutgoingIds);
    const postRoster = [
      ...myTeam.roster.filter((p) => !outSet.has(p.id)),
      ...myIncoming,
      ...replacementPlayersAddedToMe,
    ].filter((p) => p.playProbability > 0);
    for (const slotId of [0, 1, 2, 3, 4]) {
      if ((settings.lineupSlotCounts[slotId] ?? 0) === 0) continue;
      const eligible = postRoster.filter((p) => p.eligibleSlots.includes(slotId));
      if (eligible.length === 0) {
        positionalWarnings.push(
          `Warning: Trade leaves you with 0 healthy ${SLOT_MAP[slotId]}-eligible players!`
        );
      } else if (eligible.length === 1) {
        positionalWarnings.push(
          `Thin depth: Only 1 healthy ${SLOT_MAP[slotId]}-eligible player (${eligible[0].fullName}) after trade.`
        );
      }
    }
  }

  // Opponent Acceptance Likelihood (0..100)
  // Partner perceives value gain (-netValueDelta), playoff gain (-playoffGamesDelta), and star consolidation
  const partnerValGain = -netValueDelta;
  const partnerPlayoffGain = -playoffGamesDelta;
  const partnerRawScore =
    55 +
    partnerValGain * (settings.isPointsLeague ? 3.5 : 14) +
    partnerPlayoffGain * 3 +
    (diffCount < 0 ? 6 : diffCount > 0 ? -4 : 0);
  const opponentAcceptanceScore = Math.max(5, Math.min(98, Math.round(partnerRawScore)));
  const opponentAcceptanceLabel: TradeEvaluationResult['opponentAcceptanceLabel'] =
    opponentAcceptanceScore >= 70
      ? 'LIKELY'
      : opponentAcceptanceScore >= 48
        ? 'POSSIBLE'
        : opponentAcceptanceScore >= 28
          ? 'TOUGH'
          : 'UNLIKELY';

  // Optional Monte Carlo Matchup + Full Season Playoff Odds Impact
  let matchupWinProbDelta: number | undefined;
  let playoffProbDelta: number | undefined;
  let byeProbDelta: number | undefined;
  let champProbDelta: number | undefined;

  if (params.includeMonteCarloImpact && myTeam && partnerTeam && (myOutgoing.length > 0 || myIncoming.length > 0)) {
    const outSet = new Set(params.myOutgoingIds);
    const inSet = new Set(params.myIncomingIds);
    const myPostRoster = [
      ...myTeam.roster.filter((p) => !outSet.has(p.id)),
      ...myIncoming.map((p) => ({ ...p, onTeamId: myTeam.id, lineupSlotId: 12 })),
      ...replacementPlayersAddedToMe.map((p) => ({ ...p, onTeamId: myTeam.id, lineupSlotId: 12 })),
    ];
    const partnerPostRoster = [
      ...partnerTeam.roster.filter((p) => !inSet.has(p.id)),
      ...myOutgoing.map((p) => ({ ...p, onTeamId: partnerTeam.id, lineupSlotId: 12 })),
      ...replacementPlayersAddedToPartner.map((p) => ({
        ...p,
        onTeamId: partnerTeam.id,
        lineupSlotId: 12,
      })),
    ];

    const baseSeason = simulateSeasonAndPlayoffs(data, {
      trials: 800,
      seed: 5511,
      playoffReport,
    });
    const postSeason = simulateSeasonAndPlayoffs(data, {
      trials: 800,
      seed: 5511,
      playoffReport,
      rosterOverrides: {
        [myTeam.id]: myPostRoster,
        [partnerTeam.id]: partnerPostRoster,
      },
    });
    const bMe = baseSeason.teams.find((t) => t.teamId === myTeam.id);
    const pMe = postSeason.teams.find((t) => t.teamId === myTeam.id);
    if (bMe && pMe) {
      playoffProbDelta = Number(((pMe.playoffProb - bMe.playoffProb) * 100).toFixed(1));
      byeProbDelta = Number(((pMe.byeProb - bMe.byeProb) * 100).toFixed(1));
      champProbDelta = Number(((pMe.champProb - bMe.champProb) * 100).toFixed(1));
    }

    const baseMatch = simulateMatchup(data, { teamId: myTeam.id, trials: 500, seed: 5512 });
    const postData: NormalizedLeagueData = {
      ...data,
      teams: data.teams.map((t) =>
        t.id === myTeam.id
          ? { ...t, roster: myPostRoster }
          : t.id === partnerTeam.id
            ? { ...t, roster: partnerPostRoster }
            : t
      ),
    };
    const postMatch = simulateMatchup(postData, { teamId: myTeam.id, trials: 500, seed: 5512 });
    matchupWinProbDelta = Number(((postMatch.winProb - baseMatch.winProb) * 100).toFixed(1));
  }

  // Stat-by-stat deltas
  const statDeltas = settings.scoringCategories.map((cat) => {
    const inVal = [...myIncoming, ...replacementPlayersAddedToMe].reduce(
      (s, p) => s + (p.splits.blended[cat.statId] ?? 0),
      0
    );
    const outVal = [...myOutgoing, ...replacementPlayersAddedToPartner].reduce(
      (s, p) => s + (p.splits.blended[cat.statId] ?? 0),
      0
    );
    return {
      statId: cat.statId,
      abbrev: cat.abbrev,
      delta: Number((inVal - outVal).toFixed(cat.isPercentage ? 3 : 2)),
      isReverse: cat.isReverseItem,
    };
  });

  return {
    myTeamId: params.myTeamId,
    partnerTeamId: params.partnerTeamId,
    myOutgoing,
    myIncoming,
    replacementPlayersAddedToMe,
    replacementPlayersAddedToPartner,
    netValueDelta,
    netValueDeltaPct,
    seasonDelta,
    last15Delta,
    blendedDelta,
    verdict,
    playoffGamesDelta,
    playoffWeekDeltas,
    positionalWarnings,
    opponentAcceptanceScore,
    opponentAcceptanceLabel,
    matchupWinProbDelta,
    playoffProbDelta,
    byeProbDelta,
    champProbDelta,
    statDeltas,
  };
}

/**
 * Reverse Trade Finder: pick ANY star on ANY rival team and generate realistic
 * 1-for-1 and 2-for-1 trade packages from your roster.
 */
export function buildReverseTradePackages(
  myTeamId: number,
  targetPlayerId: number,
  partnerTeamId: number,
  data: NormalizedLeagueData,
  playoffReport: PlayoffScheduleReport
): ReverseTradePackage[] {
  const myTeam = data.teams.find((t) => t.id === myTeamId);
  const partnerTeam = data.teams.find((t) => t.id === partnerTeamId);
  const target = partnerTeam?.roster.find((p) => p.id === targetPlayerId);
  if (!myTeam || !partnerTeam || !target) return [];

  const myHealthy = myTeam.roster
    .filter((p) => p.playProbability > 0)
    .sort((a, b) => getPlayerValue(b, data.settings) - getPlayerValue(a, data.settings));

  const packages: ReverseTradePackage[] = [];

  // 1-for-1 packages
  for (const p of myHealthy) {
    const ev = evaluateTrade(data, playoffReport, {
      myTeamId,
      partnerTeamId,
      myOutgoingIds: [p.id],
      myIncomingIds: [target.id],
    });
    if (ev.opponentAcceptanceScore >= 40 && Math.abs(ev.netValueDeltaPct) <= 22) {
      packages.push({
        partnerTeamId,
        partnerTeamName: partnerTeam.name,
        targetPlayer: target,
        offerPlayers: [p],
        netValueDelta: ev.netValueDelta,
        opponentAcceptanceScore: ev.opponentAcceptanceScore,
        rationale: `Balanced 1-for-1 swap (${ev.playoffGamesDelta >= 0 ? '+' : ''}${ev.playoffGamesDelta} PO games)`,
      });
    }
  }

  // 2-for-1 consolidation packages (send 2 solid players for 1 star)
  for (let i = 0; i < Math.min(8, myHealthy.length); i++) {
    for (let j = i + 1; j < Math.min(10, myHealthy.length); j++) {
      const p1 = myHealthy[i];
      const p2 = myHealthy[j];
      const ev = evaluateTrade(data, playoffReport, {
        myTeamId,
        partnerTeamId,
        myOutgoingIds: [p1.id, p2.id],
        myIncomingIds: [target.id],
      });
      if (ev.opponentAcceptanceScore >= 45 && ev.netValueDelta >= -4) {
        packages.push({
          partnerTeamId,
          partnerTeamName: partnerTeam.name,
          targetPlayer: target,
          offerPlayers: [p1, p2],
          netValueDelta: ev.netValueDelta,
          opponentAcceptanceScore: ev.opponentAcceptanceScore,
          rationale: `2-for-1 star consolidation (+waiver fill, ${ev.opponentAcceptanceScore}% accept est.)`,
        });
      }
    }
  }

  return packages
    .sort(
      (a, b) =>
        b.netValueDelta * 0.6 + b.opponentAcceptanceScore * 0.4 -
        (a.netValueDelta * 0.6 + a.opponentAcceptanceScore * 0.4)
    )
    .slice(0, 5);
}

export function buildLeaguePowerMatrix(data: NormalizedLeagueData): TeamPowerRow[] {
  const settings = data.settings;
  const rows: TeamPowerRow[] = data.teams.map((t) => {
    const healthy = t.roster.filter((p) => p.playProbability > 0);
    const weeklyProjectedFPG = Number(
      healthy.reduce((s, p) => s + p.blendedFPG * 3.4, 0).toFixed(1)
    );
    const categoryZScores: Record<string, number> = {};
    for (const cat of settings.scoringCategories) {
      categoryZScores[cat.statId] = Number(
        t.roster
          .reduce((s, p) => s + (p.zScoresByStat[cat.statId] ?? 0), 0)
          .toFixed(2)
      );
    }
    const overallScore = settings.isPointsLeague
      ? Number(
          t.roster.reduce((s, p) => s + p.blendedFPG, 0).toFixed(1)
        )
      : Number(
          t.roster.reduce((s, p) => s + p.zScoreTotal, 0).toFixed(2)
        );

    return {
      teamId: t.id,
      teamName: t.name,
      abbrev: t.abbrev,
      overallScore,
      weeklyProjectedFPG,
      categoryZScores,
      rank: 0,
    };
  });

  rows.sort((a, b) => b.overallScore - a.overallScore);
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

export function findBuyLowSellHigh(
  data: NormalizedLeagueData
): BuyLowSellHighCandidate[] {
  const settings = data.settings;
  const candidates: BuyLowSellHighCandidate[] = [];

  for (const team of data.teams) {
    for (const p of team.roster) {
      if (p.splits.seasonGP < 6 || p.splits.last15GP < 3 || p.playProbability === 0) {
        continue;
      }
      const seasonVal = settings.isPointsLeague ? p.seasonFPG : p.zScoreTotal;
      const recentVal = settings.isPointsLeague
        ? p.last15FPG
        : p.seasonFPG > 0
          ? p.zScoreTotal * (p.last15FPG / p.seasonFPG)
          : p.zScoreTotal;
      const delta = Number((recentVal - seasonVal).toFixed(2));
      const threshold = settings.isPointsLeague ? 4.5 : 1.0;

      if (delta <= -threshold) {
        candidates.push({
          player: p,
          teamId: team.id,
          teamName: team.name,
          signal: 'BUY_LOW',
          seasonValue: Number(seasonVal.toFixed(1)),
          recentValue: Number(recentVal.toFixed(1)),
          delta,
          reason: `Down ${Math.abs(delta).toFixed(1)} over last 15d vs season baseline`,
        });
      } else if (delta >= threshold) {
        candidates.push({
          player: p,
          teamId: team.id,
          teamName: team.name,
          signal: 'SELL_HIGH',
          seasonValue: Number(seasonVal.toFixed(1)),
          recentValue: Number(recentVal.toFixed(1)),
          delta,
          reason: `Hot +${delta.toFixed(1)} over last 15d vs season baseline`,
        });
      }
    }
  }

  return candidates
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 16);
}

export function findSmartTradeSuggestions(
  myTeamId: number,
  data: NormalizedLeagueData,
  playoffReport: PlayoffScheduleReport
): TradeSuggestion[] {
  const myTeam = data.teams.find((t) => t.id === myTeamId);
  if (!myTeam) return [];
  const settings = data.settings;
  const proGamesMap = new Map(
    playoffReport.nbaTeams.map((t) => [t.proTeamId, t.totalPlayoffGames])
  );

  const suggestions: TradeSuggestion[] = [];
  const myRosterSorted = [...myTeam.roster]
    .filter((p) => p.playProbability > 0)
    .sort((a, b) => getPlayerValue(b, settings) - getPlayerValue(a, settings));

  for (const partner of data.teams) {
    if (partner.id === myTeamId) continue;
    for (const give of myRosterSorted.slice(1, 8)) {
      const giveVal = getPlayerValue(give, settings);
      const givePlayoff = proGamesMap.get(give.proTeamId) ?? 9;

      for (const recv of partner.roster) {
        if (recv.playProbability === 0) continue;
        const recvVal = getPlayerValue(recv, settings);
        const recvPlayoff = proGamesMap.get(recv.proTeamId) ?? 9;

        // Look for realistic value band (within ~12%) where I upgrade playoff schedule or positional/value fit
        const valDiff = recvVal - giveVal;
        const maxGap = settings.isPointsLeague ? 4.0 : 1.0;
        if (Math.abs(valDiff) > maxGap) continue;

        const playoffGain = recvPlayoff - givePlayoff;
        if (playoffGain >= 2 || valDiff >= (settings.isPointsLeague ? 1.5 : 0.4)) {
          suggestions.push({
            partnerTeamId: partner.id,
            partnerTeamName: partner.name,
            givePlayer: give,
            receivePlayer: recv,
            myGain: Number((valDiff + playoffGain * 0.8).toFixed(1)),
            partnerGain: Number((-valDiff + (give.position !== recv.position ? 1.0 : 0)).toFixed(1)),
            rationale:
              playoffGain >= 2
                ? `Similar value (${valDiff >= 0 ? '+' : ''}${valDiff.toFixed(1)}) + upgrades playoff schedule by +${playoffGain} games`
                : `Value upgrade (+${valDiff.toFixed(1)}) with balanced positional swap`,
          });
        }
      }
    }
  }

  // Deduplicate by partner + receivePlayer
  const seen = new Set<string>();
  return suggestions
    .sort((a, b) => b.myGain - a.myGain)
    .filter((s) => {
      const key = `${s.partnerTeamId}-${s.receivePlayer.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}
