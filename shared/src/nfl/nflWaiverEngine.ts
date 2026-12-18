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
      const youthBonus = age <= 23 ? 450 : age <= 25 ? 200 : 0;
      const trendBonus = Math.min(750, Math.round(Math.log10(Math.max(1, p.trendingAdds)) * 180));
      const stashScore = Math.round(p.dynastyValue + youthBonus + trendBonus);
      const winNowScore = Math.round(p.winNowValue + trendBonus * 0.15);

      const isHandcuff =
        p.position === 'RB' &&
        p.team !== 'FA' &&
        p.healthyWeeklyProjPts >= 3 &&
        p.healthyWeeklyProjPts < 11;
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
        p.dynastyValue >= 2400 || p.weeklyProjPts >= 11
          ? 22
          : p.dynastyValue >= 1400 || p.weeklyProjPts >= 8.5
            ? 12
            : p.dynastyValue >= 700 || p.weeklyProjPts >= 6.0
              ? 6
              : 2;
      const recommendedFaabPct = pctRaw;
      const recommendedFaabDollars = Math.min(
        faabRemaining,
        Math.max(1, Math.round((faabBudget * pctRaw) / 100))
      );

      const parts: string[] = [];
      if (p.trendingAdds > 0) parts.push(`🔥 ${p.trendingAdds.toLocaleString()} adds (24h)`);
      if (p.gamesPlayed > 0) parts.push(`${p.seasonPpg} PPG (${p.gamesPlayed}g)`);
      if (p.age) parts.push(`Age ${p.age}`);
      if (isHandcuff) parts.push('RB Handcuff');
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
