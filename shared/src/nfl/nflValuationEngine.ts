import {
  BASE_ROOKIE_PICK_VALUES,
  getAgeMultiplier,
  PICK_YEAR_DISCOUNT,
} from './nflConstants';
import { optimizeNflLineup } from './nflMatchupEngine';
import type {
  FantasyCalcEntry,
  NflDraftPick,
  NflNormalizedLeagueData,
  NflNormalizedPlayer,
} from './nflTypes';

const POS_VORP_BASELINE: Record<NflNormalizedPlayer['position'], number> = {
  QB: 15.0,
  RB: 8.0,
  WR: 9.0,
  TE: 6.0,
  K: 7.0,
  DEF: 7.0,
};

const PICK_TIER_SPREAD: Record<NflDraftPick['tier'], number> = {
  EARLY: 1.24,
  MID: 1.0,
  LATE: 0.82,
};

function findFantasyCalcEntry(
  p: NflNormalizedPlayer,
  fc: NflNormalizedLeagueData['fantasyCalc']
): FantasyCalcEntry | undefined {
  if (!fc) return undefined;
  if (fc.bySleeperId[p.id]) return fc.bySleeperId[p.id];
  if (p.id.startsWith('espn-')) {
    const rawEspn = p.id.slice(5);
    if (fc.byEspnId[rawEspn]) return fc.byEspnId[rawEspn];
  }
  return fc.byName[p.fullName.toLowerCase()];
}

export function applyNflValuations(
  data: NflNormalizedLeagueData,
  customMarketValues?: Record<string, number>
): NflNormalizedLeagueData {
  const allPlayers: NflNormalizedPlayer[] = [
    ...data.teams.flatMap((t) => t.players),
    ...data.freeAgents,
  ];

  const currentSeasonNum = Number(data.season) || 2026;
  const fc = data.fantasyCalc ?? null;
  const fcScale = fc && fc.maxDynastyValue > 10000 ? 10000 / fc.maxDynastyValue : 1.0;

  // League-format multipliers (calibrated to avoid 1QB inflation and ceiling compression)
  const passTdMult = data.passTdPts >= 6 ? 1.08 : data.passTdPts >= 5 ? 1.04 : 1.0;
  const fallbackQbMult = data.isSuperflex ? 1.08 * passTdMult : 0.62 * passTdMult;
  const tepMult = data.tePremium > 0 ? 1 + Math.min(0.35, data.tePremium * 0.28) : 1.0;
  const pprWrMult = data.ppr >= 1 ? 1.04 : data.ppr >= 0.5 ? 1.0 : 0.94;

  const hasCustom = customMarketValues && Object.keys(customMarketValues).length > 0;
  let matchedFcCount = 0;

  for (const p of allPlayers) {
    const fcEntry = findFantasyCalcEntry(p, fc);
    if (fcEntry) {
      matchedFcCount++;
      if ((p.age == null || p.age <= 0) && fcEntry.age != null) p.age = fcEntry.age;
      if ((!p.team || p.team === 'FA') && fcEntry.team) p.team = fcEntry.team;
      p.trend30Day = fcEntry.trend30Day;
    }

    const { mult: ageMult, tier: ageCurveTier } = getAgeMultiplier(p.position, p.age);
    p.ageCurveTier = ageCurveTier;

    // 1. Model fallback base talent curve (no depthOrder penalty, no ceiling slamming)
    const r = Math.max(1, Math.min(800, p.searchRank || 600));
    const isKOrDef = p.position === 'K' || p.position === 'DEF';
    const baseTalent = isKOrDef
      ? Math.max(30, 180 - r * 0.25)
      : Math.round(7800 * Math.exp(-r / 115) + Math.max(0, 500 - r));

    // 2. Weekly projected points: preserve exact Sleeper/ESPN scoring; only synthesize when projSource === 'model'
    if (p.projSource === 'model' || p.healthyWeeklyProjPts <= 0) {
      const talent01 = Math.min(1, baseTalent / 8300);
      const baseProj =
        p.position === 'QB'
          ? 12.5 + talent01 * 11.5 * passTdMult
          : p.position === 'RB'
            ? 4.5 + talent01 * 15.5
            : p.position === 'WR'
              ? 5.0 + talent01 * 14.5 * pprWrMult
              : p.position === 'TE'
                ? 3.5 + talent01 * 12.0 * tepMult
                : p.position === 'K'
                  ? 6.5 + (baseTalent / 180) * 3.5
                  : 6.0 + (baseTalent / 180) * 4.5;
      p.healthyWeeklyProjPts = Number(Math.max(1.0, baseProj).toFixed(1));
      p.weeklyProjPts = Number((p.healthyWeeklyProjPts * p.playProbability).toFixed(1));
      p.projSource = 'model';
    } else {
      p.weeklyProjPts = Number((p.healthyWeeklyProjPts * p.playProbability).toFixed(1));
    }

    // 3. Dynasty Value (0..10000): Custom CSV > FantasyCalc Live > Calibrated Model Fallback
    const customVal = customMarketValues?.[p.fullName.toLowerCase()];
    const tepAdj = p.position === 'TE' && data.tePremium > 0 ? tepMult : 1.0;
    const passTdAdj = p.position === 'QB' ? passTdMult : 1.0;

    if (customVal !== undefined) {
      p.dynastyValue = Math.max(25, Math.round(customVal));
      p.valueSource = 'custom';
    } else if (fcEntry && !isKOrDef) {
      const rawFcDyn = fcEntry.dynastyValue * fcScale * tepAdj * passTdAdj;
      p.dynastyValue = Math.max(25, Math.round(rawFcDyn));
      p.valueSource = 'fantasycalc';
    } else {
      let posMult = 1.0;
      if (p.position === 'QB') posMult = fallbackQbMult;
      else if (p.position === 'TE') posMult = tepMult;
      else if (p.position === 'WR') posMult = pprWrMult;
      const rawDyn = baseTalent * posMult * ageMult * (isKOrDef ? 0.15 : 1.0);
      p.dynastyValue = Math.max(25, Math.round(rawDyn));
      p.valueSource = 'model';
    }

    // 4. Win-Now / Redraft Value (0..1000): blends FantasyCalc redraftValue with league-scored VORP
    const injDiscount = p.playProbability === 0 ? 0.35 : p.playProbability < 1 ? 0.88 : 1.0;
    const baseline = POS_VORP_BASELINE[p.position] ?? 8.0;
    const vorpScore = isKOrDef
      ? Math.max(20, Math.min(240, 80 + (p.healthyWeeklyProjPts - baseline) * 22))
      : Math.max(20, Math.min(980, 250 + (p.healthyWeeklyProjPts - baseline) * 45));

    if (fcEntry && !isKOrDef && fc) {
      if (fcEntry.redraftValue > 0) {
        const fcRedraft =
          (fcEntry.redraftValue / Math.max(1, fc.maxRedraftValue)) * 960 * tepAdj * passTdAdj;
        const blended =
          p.projSource !== 'model' ? 0.65 * fcRedraft + 0.35 * vorpScore : fcRedraft;
        p.winNowValue = Math.max(5, Math.round(blended * injDiscount));
      } else {
        // Injured / off-market player in FantasyCalc (redraftValue === 0): use VORP or scaled dynasty value
        const fallbackWinNow =
          p.projSource !== 'model' ? vorpScore : Math.max(40, p.dynastyValue / 11);
        p.winNowValue = Math.max(5, Math.round(fallbackWinNow * injDiscount));
      }
    } else if (p.projSource !== 'model') {
      p.winNowValue = Math.max(5, Math.round(vorpScore * injDiscount));
    } else {
      let posMult = 1.0;
      if (p.position === 'QB') posMult = fallbackQbMult;
      else if (p.position === 'TE') posMult = tepMult;
      else if (p.position === 'WR') posMult = pprWrMult;
      const rawWinNow = (baseTalent / 9.2) * posMult * injDiscount;
      p.winNowValue = Math.max(5, Math.round(rawWinNow));
    }
  }

  // 5. Post-pass uniform normalization (prevents ceiling slamming & ties at 9999 / 999)
  let maxNonCustomDyn = 0;
  let maxWinNow = 0;
  for (const p of allPlayers) {
    if (p.valueSource !== 'custom' && p.dynastyValue > maxNonCustomDyn) {
      maxNonCustomDyn = p.dynastyValue;
    }
    if (p.winNowValue > maxWinNow) {
      maxWinNow = p.winNowValue;
    }
  }
  const dynPostScale = maxNonCustomDyn > 10000 ? 10000 / maxNonCustomDyn : 1.0;
  const winPostScale = maxWinNow > 1000 ? 1000 / maxWinNow : 1.0;
  if (dynPostScale < 1.0 || winPostScale < 1.0) {
    for (const p of allPlayers) {
      if (dynPostScale < 1.0 && p.valueSource !== 'custom') {
        p.dynastyValue = Math.max(25, Math.round(p.dynastyValue * dynPostScale));
      }
      if (winPostScale < 1.0) {
        p.winNowValue = Math.max(5, Math.round(p.winNowValue * winPostScale));
      }
    }
  }

  // 6. Assign overall Dynasty & Redraft ranks
  const byDynasty = [...allPlayers].sort((a, b) => b.dynastyValue - a.dynastyValue);
  byDynasty.forEach((p, i) => {
    p.rankDynasty = i + 1;
  });
  const byRedraft = [...allPlayers].sort((a, b) => b.winNowValue - a.winNowValue);
  byRedraft.forEach((p, i) => {
    p.rankRedraft = i + 1;
  });

  // 7. Value every owned future draft pick by projecting EARLY/MID/LATE
  const hasSeasonScoring = data.teams.some((t) => t.ppts > 0 || t.fpts > 0);
  const optPtsByRoster = new Map<number, number>();
  if (!hasSeasonScoring) {
    for (const t of data.teams) {
      optPtsByRoster.set(t.rosterId, optimizeNflLineup(t.players, data.starterSlots).totalPts);
    }
  }

  const teamsByStrength = [...data.teams].sort((a, b) => {
    if (hasSeasonScoring) {
      return (a.ppts || a.fpts) - (b.ppts || b.fpts) || a.wins - b.wins;
    }
    return (optPtsByRoster.get(a.rosterId) ?? 0) - (optPtsByRoster.get(b.rosterId) ?? 0);
  });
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

      const exactKey = `${pick.season}-R${pick.round}-${tier}`;
      const anyKey = `${pick.season}-R${pick.round}-ANY`;
      const fcExact = fc?.picks?.[exactKey];
      const fcAny = fc?.picks?.[anyKey];

      if (fcExact && fcExact > 0) {
        pick.dynastyValue = Math.round(fcExact * fcScale * dynPostScale);
      } else if (fcAny && fcAny > 0) {
        pick.dynastyValue = Math.round(fcAny * PICK_TIER_SPREAD[tier] * fcScale * dynPostScale);
      } else {
        const baseRound = BASE_ROOKIE_PICK_VALUES[pick.round] ?? {
          EARLY: 320,
          MID: 240,
          LATE: 180,
        };
        const yrsOut = Math.max(1, Math.min(3, pick.season - currentSeasonNum));
        const disc = PICK_YEAR_DISCOUNT[yrsOut] ?? 0.78;
        const sfPickBoost = data.isSuperflex && pick.round === 1 ? 1.15 : 1.0;
        pick.dynastyValue = Math.round(baseRound[tier] * disc * sfPickBoost * dynPostScale);
      }

      const roundLabel =
        pick.round === 1 ? '1st' : pick.round === 2 ? '2nd' : pick.round === 3 ? '3rd' : `${pick.round}th`;
      pick.label = `${pick.season} ${tier[0] + tier.slice(1).toLowerCase()} ${roundLabel} (${pick.originalOwnerName})`;
    }
  }

  data.valuationSource = hasCustom
    ? 'custom'
    : fc && matchedFcCount > 0
      ? 'fantasycalc'
      : 'model';

  return data;
}
