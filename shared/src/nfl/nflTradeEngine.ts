import type {
  NflDraftPick,
  NflNormalizedLeagueData,
  NflNormalizedPlayer,
  NflRosterAuditReport,
  NflSmartTrade,
  NflTradeEvaluation,
} from './nflTypes';

function verdictFromPct(
  pct: number
): NflTradeEvaluation['dynastyVerdict'] {
  if (pct >= 12) return 'STRONG_WIN';
  if (pct >= 4) return 'SLIGHT_WIN';
  if (pct <= -12) return 'STRONG_LOSS';
  if (pct <= -4) return 'SLIGHT_LOSS';
  return 'FAIR';
}

/**
 * Applies a realistic Stud Consolidation Premium:
 * In fantasy football (especially Dynasty & 10-team leagues), 1 elite stud
 * is worth MORE than 3 mediocre bench pieces whose raw values sum to the same total.
 */
function adjustedPackageValue(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => b - a);
  const rawSum = sorted.reduce((s, v) => s + v, 0);
  const topAsset = sorted[0];
  // Top-asset consolidation bonus (~8% of top asset value when packaging fewer assets)
  const studBonus = topAsset * 0.08 * (1 / Math.sqrt(sorted.length));
  return rawSum + studBonus;
}

export function evaluateNflTrade(
  data: NflNormalizedLeagueData,
  audit: NflRosterAuditReport,
  params: {
    myRosterId: number;
    partnerRosterId: number;
    myOutgoingPlayerIds: string[];
    myIncomingPlayerIds: string[];
    myOutgoingPickIds: string[];
    myIncomingPickIds: string[];
  }
): NflTradeEvaluation {
  const myTeam = data.teams.find((t) => t.rosterId === params.myRosterId);
  const partnerTeam = data.teams.find((t) => t.rosterId === params.partnerRosterId);

  const myOutgoingPlayers: NflNormalizedPlayer[] = (myTeam?.players ?? []).filter((p) =>
    params.myOutgoingPlayerIds.includes(p.id)
  );
  const myIncomingPlayers: NflNormalizedPlayer[] = (partnerTeam?.players ?? []).filter((p) =>
    params.myIncomingPlayerIds.includes(p.id)
  );
  const myOutgoingPicks: NflDraftPick[] = (myTeam?.picks ?? []).filter((pk) =>
    params.myOutgoingPickIds.includes(pk.id)
  );
  const myIncomingPicks: NflDraftPick[] = (partnerTeam?.picks ?? []).filter((pk) =>
    params.myIncomingPickIds.includes(pk.id)
  );

  const outDynVals = [
    ...myOutgoingPlayers.map((p) => p.dynastyValue),
    ...myOutgoingPicks.map((pk) => pk.dynastyValue),
  ];
  const inDynVals = [
    ...myIncomingPlayers.map((p) => p.dynastyValue),
    ...myIncomingPicks.map((pk) => pk.dynastyValue),
  ];

  const outDynAdj = adjustedPackageValue(outDynVals);
  const inDynAdj = adjustedPackageValue(inDynVals);
  const dynastyDelta = Math.round(inDynAdj - outDynAdj);
  const dynastyDeltaPct = Number(
    ((dynastyDelta / Math.max(500, outDynAdj)) * 100).toFixed(1)
  );

  const outWinNow = myOutgoingPlayers.reduce((s, p) => s + p.weeklyProjPts, 0);
  const inWinNow = myIncomingPlayers.reduce((s, p) => s + p.weeklyProjPts, 0);
  const winNowDelta = Number((inWinNow - outWinNow).toFixed(1));
  const winNowPct = (winNowDelta / Math.max(5, outWinNow)) * 100;

  const avgAge = (arr: NflNormalizedPlayer[]) => {
    const aged = arr.filter((p) => p.age != null && p.age > 0);
    if (aged.length === 0) return null;
    return aged.reduce((s, p) => s + (p.age ?? 25), 0) / aged.length;
  };
  const outAge = avgAge(myOutgoingPlayers);
  const inAge = avgAge(myIncomingPlayers);
  const avgAgeDelta =
    outAge != null && inAge != null ? Number((inAge - outAge).toFixed(1)) : 0;

  const totalOutAssets = outDynVals.length;
  const totalInAssets = inDynVals.length;
  const studPremiumNote =
    totalOutAssets !== totalInAssets
      ? totalInAssets < totalOutAssets
        ? `Stud consolidation bonus applied (${totalOutAssets}-for-${totalInAssets} favors getting the best player).`
        : `Multi-asset depth dilution applied (${totalOutAssets}-for-${totalInAssets} requires extra value to give up the best asset).`
      : null;

  const contextNote =
    audit.tier === 'CONTENDER' && winNowDelta > 2
      ? `Fits your Contender window: adds +${winNowDelta} weekly projected pts.`
      : audit.tier === 'REBUILDER' && dynastyDelta > 0 && avgAgeDelta <= 0
        ? `Fits your Rebuilder plan: adds +${dynastyDelta} dynasty value while getting younger.`
        : dynastyDelta >= 0
          ? `Positive long-term asset value (+${dynastyDelta} dynasty pts).`
          : `Negative long-term asset value (${dynastyDelta} dynasty pts) — ensure win-now boost justifies the price.`;

  return {
    myRosterId: params.myRosterId,
    partnerRosterId: params.partnerRosterId,
    myOutgoingPlayers,
    myIncomingPlayers,
    myOutgoingPicks,
    myIncomingPicks,
    dynastyDelta,
    dynastyDeltaPct,
    dynastyVerdict: verdictFromPct(dynastyDeltaPct),
    winNowDelta,
    winNowVerdict: verdictFromPct(winNowPct),
    avgAgeDelta,
    studPremiumNote,
    contextNote,
  };
}

export function findSmartNflTrades(
  myRosterId: number,
  data: NflNormalizedLeagueData,
  audit: NflRosterAuditReport
): NflSmartTrade[] {
  const myTeam = data.teams.find((t) => t.rosterId === myRosterId);
  if (!myTeam) return [];

  const tierByRoster = new Map(audit.powerMatrix.map((r) => [r.rosterId, r.tier]));
  const suggestions: NflSmartTrade[] = [];

  for (const partner of data.teams) {
    if (partner.rosterId === myRosterId) continue;
    const partnerTier = tierByRoster.get(partner.rosterId) ?? 'RETOOL';

    // Case 1: I am Contender/Retool -> buy veteran win-now RB/WR from Rebuilder for a pick
    if (audit.tier !== 'REBUILDER' && partnerTier === 'REBUILDER') {
      const targetVet = partner.players
        .filter(
          (p) =>
            (p.position === 'RB' || p.position === 'WR' || p.position === 'TE') &&
            (p.age ?? 24) >= 26 &&
            p.winNowValue >= 320
        )
        .sort((a, b) => b.winNowValue - a.winNowValue)[0];
      const matchingPick = myTeam.picks.find(
        (pk) =>
          targetVet &&
          Math.abs(pk.dynastyValue - targetVet.dynastyValue) <= 1400
      );
      if (targetVet && matchingPick) {
        suggestions.push({
          partnerRosterId: partner.rosterId,
          partnerTeamName: partner.teamName,
          partnerTier,
          giveLabel: matchingPick.label,
          receiveLabel: `${targetVet.fullName} (${targetVet.position}, age ${targetVet.age ?? '?'})`,
          rationale: `Buy win-now production from a Rebuilder using future draft capital.`,
          dynastyDelta: targetVet.dynastyValue - matchingPick.dynastyValue,
          winNowDelta: targetVet.weeklyProjPts,
        });
      }
    }

    // Case 2: I have aging RB/WR -> sell to Contender for their pick or young WR
    if (audit.sellBeforeCliff.length > 0 && partnerTier === 'CONTENDER') {
      const vet = audit.sellBeforeCliff[0];
      const partnerPick = partner.picks.find(
        (pk) => Math.abs(pk.dynastyValue - vet.dynastyValue) <= 1500
      );
      if (partnerPick) {
        suggestions.push({
          partnerRosterId: partner.rosterId,
          partnerTeamName: partner.teamName,
          partnerTier,
          giveLabel: `${vet.fullName} (${vet.position}, age ${vet.age ?? '?'})`,
          receiveLabel: partnerPick.label,
          rationale: `Cash out aging veteran to a Contender before the age cliff.`,
          dynastyDelta: partnerPick.dynastyValue - vet.dynastyValue,
          winNowDelta: -vet.weeklyProjPts,
        });
      }
    }
  }

  return suggestions.slice(0, 6);
}
