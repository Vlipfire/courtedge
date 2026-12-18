import { PRO_TEAM_MAP } from '../constants';
import type { NormalizedLeagueData } from '../types';

/**
 * 2026-27 NBA Team Pace & Fantasy Points Allowed (DvP) multipliers.
 * > 1.00 = fast pace / generous defense (favorable fantasy matchup)
 * < 1.00 = slow pace / elite defense (tough fantasy matchup)
 */
export const NBA_TEAM_DVP_MULT: Record<number, number> = {
  1: 1.04, // ATL (fast pace)
  2: 0.94, // BOS (elite defense)
  3: 1.04, // NOP
  4: 1.04, // CHI (fast pace)
  5: 0.95, // CLE (strong defense)
  6: 1.01, // DAL
  7: 1.0, // DEN
  8: 1.02, // DET
  9: 0.99, // GSW
  10: 0.95, // HOU (strong defense)
  11: 1.05, // IND (very fast pace)
  12: 0.97, // LAC
  13: 1.01, // LAL
  14: 0.96, // MIA (slow pace)
  15: 1.01, // MIL
  16: 0.94, // MIN (elite defense)
  17: 1.05, // BKN
  18: 0.96, // NYK (slow pace / tough D)
  19: 0.94, // ORL (elite defense)
  20: 1.0, // PHI
  21: 1.01, // PHX
  22: 1.04, // POR
  23: 1.03, // SAC (fast pace)
  24: 1.0, // SAS
  25: 0.93, // OKC (elite defense)
  26: 1.06, // UTA (fast / generous D)
  27: 1.07, // WAS (fastest / most generous D)
  28: 1.04, // TOR
  29: 1.02, // MEM (fast pace)
  30: 1.05, // CHA
};

export interface GameMatchupFactor {
  multiplier: number;
  oppProTeamId: number;
  oppAbbrev: string;
  isHome: boolean;
  isB2b: boolean;
  tier: 'EASY' | 'AVG' | 'TOUGH';
}

export function getGameMatchupFactor(
  proTeamId: number,
  scoringPeriodId: number,
  proSchedule: NormalizedLeagueData['proSchedule']
): GameMatchupFactor {
  const games = proSchedule[proTeamId]?.[scoringPeriodId];
  if (!games || games.length === 0) {
    return {
      multiplier: 1.0,
      oppProTeamId: 0,
      oppAbbrev: 'OFF',
      isHome: false,
      isB2b: false,
      tier: 'AVG',
    };
  }
  const g = games[0];
  const isHome = g.homeProTeamId === proTeamId;
  const oppProTeamId = isHome ? g.awayProTeamId : g.homeProTeamId;
  const oppAbbrev = PRO_TEAM_MAP[oppProTeamId] ?? 'NBA';
  const isB2b = (proSchedule[proTeamId]?.[scoringPeriodId - 1]?.length ?? 0) > 0;

  const dvp = NBA_TEAM_DVP_MULT[oppProTeamId] ?? 1.0;
  const homeMult = isHome ? 1.015 : 0.985;
  const b2bMult = isB2b ? 0.96 : 1.0;
  const multiplier = Number((dvp * homeMult * b2bMult).toFixed(3));
  const tier: GameMatchupFactor['tier'] =
    multiplier >= 1.025 ? 'EASY' : multiplier <= 0.965 ? 'TOUGH' : 'AVG';

  return {
    multiplier,
    oppProTeamId,
    oppAbbrev,
    isHome,
    isB2b,
    tier,
  };
}
