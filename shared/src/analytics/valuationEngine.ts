import {
  PERCENTAGE_STAT_COMPONENTS,
  STANDARD_ESPN_POINTS_WEIGHTS,
} from '../constants';
import type {
  NormalizedLeagueData,
  NormalizedPlayer,
  NormalizedSettings,
  StatLine,
} from '../types';

export function computeFantasyPoints(
  line: StatLine,
  weights: Record<string, number>
): number {
  let total = 0;
  for (const [statId, weight] of Object.entries(weights)) {
    if (!weight) continue;
    total += (line[statId] ?? 0) * weight;
  }
  return total;
}

export function getPlayerValue(
  player: NormalizedPlayer,
  settings: NormalizedSettings
): number {
  return settings.isPointsLeague ? player.blendedFPG : player.zScoreTotal;
}

export function applyValuations(
  data: NormalizedLeagueData,
  puntStats: string[] = []
): NormalizedLeagueData {
  const puntSet = new Set(puntStats);
  const allPlayers: NormalizedPlayer[] = [
    ...data.teams.flatMap((t) => [...t.roster, ...(t.pendingMoves?.added ?? [])]),
    ...data.freeAgents,
  ];

  // 1. Always compute Points metrics (used in Points leagues & as secondary reference)
  const weights =
    Object.keys(data.settings.scoringWeights).length > 0
      ? data.settings.scoringWeights
      : STANDARD_ESPN_POINTS_WEIGHTS;

  for (const p of allPlayers) {
    p.seasonFPG = computeFantasyPoints(p.splits.season, weights);
    p.last7FPG = computeFantasyPoints(p.splits.last7, weights);
    p.last15FPG = computeFantasyPoints(p.splits.last15, weights);
    p.projectedFPG = computeFantasyPoints(p.splits.projected, weights);
    p.blendedFPG = computeFantasyPoints(p.splits.blended, weights);
    const stdFPG = computeFantasyPoints(p.splits.blended, STANDARD_ESPN_POINTS_WEIGHTS);
    // Normalize standard FPG scale to league scoring scale for meaningful edge comparison
    const scaleFactor =
      p.blendedFPG > 0 && stdFPG > 0 ? 1 : 1;
    p.leagueScoringEdge = Number((p.blendedFPG - stdFPG * scaleFactor * 0.65).toFixed(2));
    p.trendDelta =
      p.splits.last15GP >= 2 && p.splits.seasonGP >= 3
        ? Number((p.last15FPG - p.seasonFPG).toFixed(2))
        : p.splits.last7GP >= 1 && p.splits.seasonGP >= 3
          ? Number((p.last7FPG - p.seasonFPG).toFixed(2))
          : 0;

    // Per-player empirical volatility from multi-window split dispersion + shooting/3PA profile
    const baseRef = Math.max(12, p.seasonFPG || p.blendedFPG || 20);
    const disp7 = p.splits.last7GP >= 2 ? Math.abs(p.last7FPG - baseRef) / baseRef : 0;
    const disp15 = p.splits.last15GP >= 3 ? Math.abs(p.last15FPG - baseRef) / baseRef : 0;
    const threePa = p.splits.blended['18'] ?? 0;
    const fgPct = p.splits.blended['19'] ?? 0.46;
    const profileVar =
      0.26 +
      Math.min(0.08, threePa * 0.008) +
      (fgPct < 0.43 ? 0.03 : fgPct > 0.54 ? -0.04 : 0) +
      Math.min(0.12, (disp7 * 0.4 + disp15 * 0.6) * 0.35);
    p.volatilityPct = Number(Math.max(0.22, Math.min(0.48, profileVar)).toFixed(3));
    p.consistencyTier =
      p.volatilityPct <= 0.275
        ? 'IRONMAN'
        : p.volatilityPct <= 0.345
          ? 'BALANCED'
          : 'BOOM_BUST';
  }

  // 2. Compute Category Z-Scores across top fantasy-relevant pool
  const poolSize = Math.min(
    allPlayers.length,
    data.settings.size * (data.settings.activeSlots.length + data.settings.benchSlotCount) + 25
  );
  const relevantPool = [...allPlayers]
    .sort((a, b) => b.percentOwned - a.percentOwned || b.blendedFPG - a.blendedFPG)
    .slice(0, Math.max(20, poolSize));

  const activeCats = data.settings.scoringCategories.length > 0
    ? data.settings.scoringCategories
    : [];

  // Precompute league averages for percentage stats (volume-weighted)
  const pctLeagueAvg: Record<string, number> = {};
  for (const [pctId, comp] of Object.entries(PERCENTAGE_STAT_COMPONENTS)) {
    let sumMade = 0;
    let sumAtt = 0;
    for (const p of relevantPool) {
      sumMade += p.splits.blended[comp.made] ?? 0;
      sumAtt += p.splits.blended[comp.att] ?? 0;
    }
    pctLeagueAvg[pctId] = sumAtt > 0 ? sumMade / sumAtt : 0.45;
  }

  const statMean: Record<string, number> = {};
  const statStd: Record<string, number> = {};

  const rawMetricForPlayer = (p: NormalizedPlayer, statId: string): number => {
    const pctComp = PERCENTAGE_STAT_COMPONENTS[statId];
    if (pctComp) {
      const made = p.splits.blended[pctComp.made] ?? 0;
      const att = p.splits.blended[pctComp.att] ?? 0;
      return made - pctLeagueAvg[statId] * att;
    }
    return p.splits.blended[statId] ?? 0;
  };

  for (const cat of activeCats) {
    const vals = relevantPool.map((p) => rawMetricForPlayer(p, cat.statId));
    const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    const variance =
      vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, vals.length);
    statMean[cat.statId] = mean;
    statStd[cat.statId] = Math.sqrt(variance) || 1;
  }

  for (const p of allPlayers) {
    const zByStat: Record<string, number> = {};
    let zTotal = 0;
    for (const cat of activeCats) {
      const raw = rawMetricForPlayer(p, cat.statId);
      const rawZ = (raw - (statMean[cat.statId] ?? 0)) / (statStd[cat.statId] ?? 1);
      const signedZ = cat.isReverseItem ? -rawZ : rawZ;
      zByStat[cat.statId] = Number(signedZ.toFixed(2));
      if (!puntSet.has(cat.statId)) {
        zTotal += signedZ;
      }
    }
    p.zScoresByStat = zByStat;
    p.zScoreTotal = Number(zTotal.toFixed(2));
  }

  // 3. Compute VORP & overall rank
  const sorted = [...allPlayers].sort(
    (a, b) => getPlayerValue(b, data.settings) - getPlayerValue(a, data.settings)
  );
  const replacementIdx = Math.min(
    sorted.length - 1,
    data.settings.size * (data.settings.activeSlots.length + data.settings.benchSlotCount)
  );
  const replacementVal =
    sorted[replacementIdx] ? getPlayerValue(sorted[replacementIdx], data.settings) : 0;

  sorted.forEach((p, idx) => {
    p.rank = idx + 1;
    p.vorp = Number((getPlayerValue(p, data.settings) - replacementVal).toFixed(2));
  });

  return data;
}
