import type {
  NflNormalizedLeagueData,
  NflWaiverReport,
  NflWaiverTarget,
} from './nflTypes';

export function buildNflWaiverReport(
  rosterId: number,
  data: NflNormalizedLeagueData
): NflWaiverReport {
  const team = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const faabBudget = Math.max(1, data.faabBudget || 100);
  const faabRemaining = Math.max(0, team.faabRemaining);

  const scored: NflWaiverTarget[] = data.freeAgents
    .filter((p) => p.position !== 'K' && p.position !== 'DEF')
    .map((p) => {
      const age = p.age ?? 25;
      const youthBonus = age <= 23 ? 1800 : age <= 25 ? 900 : 0;
      const trendBonus = Math.min(2000, Math.round(Math.log10(Math.max(1, p.trendingAdds)) * 350));
      const stashScore = Math.round(p.dynastyValue + youthBonus + trendBonus);
      const winNowScore = Math.round(p.winNowValue + trendBonus * 0.25);

      const isHandcuff = p.position === 'RB' && p.depthOrder === 2;
      const isTaxiGem = age <= 23 && p.yearsExp <= 1;
      const tag: NflWaiverTarget['tag'] = isTaxiGem
        ? 'TAXI_GEM'
        : isHandcuff
          ? 'HANDCUFF'
          : stashScore > winNowScore * 10
            ? 'DYNASTY_STASH'
            : 'WIN_NOW';

      // Recommended FAAB % scaled to league's actual FAAB budget (e.g. $250 in Durin's Folk)
      const pctRaw =
        stashScore >= 4500 || winNowScore >= 450
          ? 22
          : stashScore >= 3000 || winNowScore >= 320
            ? 12
            : stashScore >= 1800 || winNowScore >= 200
              ? 6
              : 2;
      const recommendedFaabPct = pctRaw;
      const recommendedFaabDollars = Math.min(
        faabRemaining,
        Math.max(1, Math.round((faabBudget * pctRaw) / 100))
      );

      const parts: string[] = [];
      if (p.trendingAdds > 0) parts.push(`🔥 ${p.trendingAdds.toLocaleString()} adds (24h)`);
      if (p.age) parts.push(`Age ${p.age}`);
      if (isHandcuff) parts.push('RB2 Handcuff');
      else if (isTaxiGem) parts.push('Young Upside / Taxi');

      return {
        player: p,
        stashScore,
        winNowScore,
        recommendedFaabPct,
        recommendedFaabDollars,
        tag,
        reason: parts.join(' · ') || `${p.position} depth (${p.team})`,
      };
    });

  const dynastyStashes = [...scored]
    .sort((a, b) => b.stashScore - a.stashScore)
    .slice(0, 25);

  const winNowAdds = [...scored]
    .sort((a, b) => b.winNowScore - a.winNowScore)
    .slice(0, 25);

  return {
    faabBudget,
    faabRemaining,
    dynastyStashes,
    winNowAdds,
  };
}
