import {
  BASE_ROOKIE_PICK_VALUES,
  getAgeMultiplier,
  PICK_YEAR_DISCOUNT,
} from './nflConstants';
import type {
  NflDraftPick,
  NflNormalizedLeagueData,
  NflNormalizedPlayer,
} from './nflTypes';

export function applyNflValuations(
  data: NflNormalizedLeagueData,
  customMarketValues?: Record<string, number>
): NflNormalizedLeagueData {
  const allPlayers: NflNormalizedPlayer[] = [
    ...data.teams.flatMap((t) => t.players),
    ...data.freeAgents,
  ];

  const currentSeasonNum = Number(data.season) || 2026;
  const sfQbMult = data.isSuperflex ? 1.48 : 1.0;
  const passTdMult = data.passTdPts >= 6 ? 1.12 : data.passTdPts >= 5 ? 1.06 : 1.0;
  const tepMult = data.tePremium > 0 ? 1 + data.tePremium * 0.45 : 1.0;
  const pprWrMult = data.ppr >= 1 ? 1.06 : data.ppr >= 0.5 ? 1.02 : 0.96;

  for (const p of allPlayers) {
    // Convert Sleeper searchRank (1 = #1 overall asset, 500+ = deep stash) into smooth base talent curve
    const r = Math.max(1, Math.min(800, p.searchRank || 600));
    const baseTalent =
      p.position === 'K' || p.position === 'DEF'
        ? Math.max(40, 220 - r * 0.35)
        : Math.round(9200 * Math.exp(-r / 125) + Math.max(0, 650 - r));

    let posMult = 1.0;
    if (p.position === 'QB') posMult = sfQbMult * passTdMult;
    else if (p.position === 'TE') posMult = tepMult;
    else if (p.position === 'WR') posMult = pprWrMult;

    const depthBoost = p.depthOrder === 1 ? 1.06 : p.depthOrder === 2 ? 0.92 : 0.85;
    const { mult: ageMult, tier: ageCurveTier } = getAgeMultiplier(p.position, p.age);

    // Dynasty Value (0..10000 KTC-style scale), honoring optional custom KTC/FantasyCalc import
    const customVal = customMarketValues?.[p.fullName.toLowerCase()];
    const rawDynasty =
      customVal !== undefined
        ? customVal
        : baseTalent * posMult * ageMult * (p.position === 'K' || p.position === 'DEF' ? 0.12 : 1.0);
    p.dynastyValue = Math.max(25, Math.min(9999, Math.round(rawDynasty)));
    p.ageCurveTier = ageCurveTier;

    // Win-Now / Redraft Value (0..1000 scale) — ignores future age decline, applies injury & depth
    const injDiscount = p.playProbability === 0 ? 0.35 : p.playProbability < 1 ? 0.88 : 1.0;
    const rawWinNow = (baseTalent / 9.5) * posMult * depthBoost * injDiscount;
    p.winNowValue = Math.max(5, Math.min(999, Math.round(rawWinNow)));

    // Weekly Projected Fantasy Points (calibrated to realistic PPR / 5pt Pass TD / TEP scoring)
    const baseProj =
      p.position === 'QB'
        ? 11 + (p.winNowValue / 1000) * 14.5 * passTdMult
        : p.position === 'RB'
          ? 4.5 + (p.winNowValue / 1000) * 16.5
          : p.position === 'WR'
            ? 5.0 + (p.winNowValue / 1000) * 16.0 * pprWrMult
            : p.position === 'TE'
              ? 3.8 + (p.winNowValue / 1000) * 13.5 * tepMult
              : p.position === 'K'
                ? 6.5 + (p.winNowValue / 1000) * 4.5
                : 6.0 + (p.winNowValue / 1000) * 5.0;

    p.weeklyProjPts = Number(Math.max(1.0, baseProj * p.playProbability).toFixed(1));
  }

  // Assign overall Dynasty & Redraft ranks
  const byDynasty = [...allPlayers].sort((a, b) => b.dynastyValue - a.dynastyValue);
  byDynasty.forEach((p, i) => {
    p.rankDynasty = i + 1;
  });
  const byRedraft = [...allPlayers].sort((a, b) => b.winNowValue - a.winNowValue);
  byRedraft.forEach((p, i) => {
    p.rankRedraft = i + 1;
  });

  // Value every owned future draft pick by projecting EARLY/MID/LATE from original owner's MaxPF / standings
  const teamsByStrength = [...data.teams].sort(
    (a, b) => (a.ppts || a.fpts) - (b.ppts || b.fpts) || a.wins - b.wins
  );
  const rankByRosterId = new Map<number, number>();
  teamsByStrength.forEach((t, idx) => rankByRosterId.set(t.rosterId, idx + 1)); // 1 = worst team -> EARLY pick!
  const nTeams = Math.max(1, data.teams.length);

  for (const team of data.teams) {
    for (const pick of team.picks) {
      const origRank = rankByRosterId.get(pick.originalRosterId) ?? Math.ceil(nTeams / 2);
      const tier: NflDraftPick['tier'] =
        origRank <= Math.ceil(nTeams / 3)
          ? 'EARLY'
          : origRank > Math.floor((nTeams * 2) / 3)
            ? 'LATE'
            : 'MID';
      pick.tier = tier;
      const baseRound = BASE_ROOKIE_PICK_VALUES[pick.round] ?? {
        EARLY: 400,
        MID: 300,
        LATE: 200,
      };
      const yrsOut = Math.max(1, Math.min(3, pick.season - currentSeasonNum));
      const disc = PICK_YEAR_DISCOUNT[yrsOut] ?? 0.78;
      const sfPickBoost = data.isSuperflex && pick.round === 1 ? 1.12 : 1.0;
      pick.dynastyValue = Math.round(baseRound[tier] * disc * sfPickBoost);
      const roundLabel =
        pick.round === 1 ? '1st' : pick.round === 2 ? '2nd' : pick.round === 3 ? '3rd' : `${pick.round}th`;
      pick.label = `${pick.season} ${tier[0] + tier.slice(1).toLowerCase()} ${roundLabel} (${pick.originalOwnerName})`;
    }
  }

  return data;
}
