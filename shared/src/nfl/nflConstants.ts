export const DEFAULT_SLEEPER_LEAGUE_ID = '1334763363342774272';
export const DEFAULT_NFL_SEASON = '2026';

export const NFL_ACTIVE_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'] as const;
export type NflPosition = (typeof NFL_ACTIVE_POSITIONS)[number];

export const SLEEPER_SLOT_ELIGIBILITY: Record<string, NflPosition[]> = {
  QB: ['QB'],
  RB: ['RB'],
  WR: ['WR'],
  TE: ['TE'],
  FLEX: ['RB', 'WR', 'TE'],
  REC_FLEX: ['WR', 'TE'],
  WRRB_FLEX: ['RB', 'WR'],
  SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'],
  K: ['K'],
  DEF: ['DEF'],
};

export const ESPN_FFL_SLOT_MAP: Record<number, string> = {
  0: 'QB',
  2: 'RB',
  3: 'WRRB_FLEX',
  4: 'WR',
  5: 'REC_FLEX',
  6: 'TE',
  7: 'SUPER_FLEX',
  16: 'DEF',
  17: 'K',
  20: 'BN',
  21: 'IR',
  23: 'FLEX',
};

export const ESPN_FFL_DEFAULT_POS_MAP: Record<number, NflPosition> = {
  1: 'QB',
  2: 'RB',
  3: 'WR',
  4: 'TE',
  5: 'K',
  16: 'DEF',
};

export const ESPN_NFL_PRO_TEAM_MAP: Record<number, string> = {
  0: 'FA',
  1: 'ATL',
  2: 'BUF',
  3: 'CHI',
  4: 'CIN',
  5: 'CLE',
  6: 'DAL',
  7: 'DEN',
  8: 'DET',
  9: 'GB',
  10: 'TEN',
  11: 'IND',
  12: 'KC',
  13: 'LV',
  14: 'LAR',
  15: 'MIA',
  16: 'MIN',
  17: 'NE',
  18: 'NO',
  19: 'NYG',
  20: 'NYJ',
  21: 'PHI',
  22: 'ARI',
  23: 'PIT',
  24: 'LAC',
  25: 'SF',
  26: 'SEA',
  27: 'TB',
  28: 'WAS',
  29: 'CAR',
  30: 'JAX',
  33: 'BAL',
  34: 'HOU',
};

export const NFL_INJURY_PLAY_PROB: Record<string, number> = {
  ACTIVE: 1.0,
  PROBABLE: 0.9,
  QUESTIONABLE: 0.72,
  DOUBTFUL: 0.2,
  OUT: 0.0,
  IR: 0.0,
  PUP: 0.0,
  SUS: 0.0,
  NA: 0.0,
};

// Base rookie draft pick values (calibrated to FantasyCalc 0-10000 1QB scale)
export const BASE_ROOKIE_PICK_VALUES: Record<
  number,
  { EARLY: number; MID: number; LATE: number }
> = {
  1: { EARLY: 4400, MID: 3100, LATE: 2450 },
  2: { EARLY: 1950, MID: 1550, LATE: 1250 },
  3: { EARLY: 950, MID: 720, LATE: 550 },
  4: { EARLY: 420, MID: 310, LATE: 220 },
};

// Position-specific weekly scoring volatility (coefficient of variation for Monte Carlo)
export const NFL_POS_VARIANCE_CV: Record<NflPosition, number> = {
  QB: 0.30,
  RB: 0.42,
  WR: 0.45,
  TE: 0.48,
  K: 0.35,
  DEF: 0.50,
};

// Future-year discount multiplier for rookie picks (+1 yr = next draft, +2 yrs, +3 yrs)
export const PICK_YEAR_DISCOUNT: Record<number, number> = {
  1: 1.0,
  2: 0.9,
  3: 0.81,
};

export function getAgeMultiplier(
  pos: NflPosition,
  age: number | null
): { mult: number; tier: 'ASCENDING' | 'PRIME' | 'PEAK' | 'DECLINING' | 'CLIFF' } {
  if (age == null || age <= 0) return { mult: 1.0, tier: 'PRIME' };
  if (pos === 'QB') {
    if (age <= 24) return { mult: 1.15, tier: 'ASCENDING' };
    if (age <= 30) return { mult: 1.05, tier: 'PRIME' };
    if (age <= 33) return { mult: 0.92, tier: 'PEAK' };
    if (age <= 36) return { mult: 0.72, tier: 'DECLINING' };
    return { mult: 0.48, tier: 'CLIFF' };
  }
  if (pos === 'RB') {
    if (age <= 23) return { mult: 1.18, tier: 'ASCENDING' };
    if (age <= 25) return { mult: 1.05, tier: 'PRIME' };
    if (age === 26) return { mult: 0.9, tier: 'PEAK' };
    if (age <= 28) return { mult: 0.68, tier: 'DECLINING' };
    return { mult: 0.42, tier: 'CLIFF' };
  }
  if (pos === 'WR') {
    if (age <= 23) return { mult: 1.16, tier: 'ASCENDING' };
    if (age <= 27) return { mult: 1.05, tier: 'PRIME' };
    if (age <= 29) return { mult: 0.9, tier: 'PEAK' };
    if (age <= 31) return { mult: 0.7, tier: 'DECLINING' };
    return { mult: 0.48, tier: 'CLIFF' };
  }
  if (pos === 'TE') {
    if (age <= 24) return { mult: 1.15, tier: 'ASCENDING' };
    if (age <= 28) return { mult: 1.04, tier: 'PRIME' };
    if (age <= 30) return { mult: 0.88, tier: 'PEAK' };
    if (age <= 32) return { mult: 0.68, tier: 'DECLINING' };
    return { mult: 0.45, tier: 'CLIFF' };
  }
  return { mult: 0.85, tier: 'PRIME' };
}
