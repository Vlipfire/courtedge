export const DEFAULT_LEAGUE_ID = 174724;
export const DEFAULT_SEASON_ID = 2027;

export const STATS_MAP: Record<string, string> = {
  '0': 'PTS',
  '1': 'BLK',
  '2': 'STL',
  '3': 'AST',
  '4': 'OREB',
  '5': 'DREB',
  '6': 'REB',
  '7': 'EJ',
  '8': 'FF',
  '9': 'PF',
  '10': 'TF',
  '11': 'TO',
  '12': 'DQ',
  '13': 'FGM',
  '14': 'FGA',
  '15': 'FTM',
  '16': 'FTA',
  '17': '3PM',
  '18': '3PA',
  '19': 'FG%',
  '20': 'FT%',
  '21': '3P%',
  '22': 'AFG%',
  '23': 'FGMI',
  '24': 'FTMI',
  '25': '3PMI',
  '26': 'APG',
  '27': 'BPG',
  '28': 'MPG',
  '29': 'PPG',
  '30': 'RPG',
  '31': 'SPG',
  '32': 'TOPG',
  '33': '3PG',
  '34': 'PPM',
  '35': 'A/TO',
  '36': 'STR',
  '37': 'DD',
  '38': 'TD',
  '39': 'QD',
  '40': 'MIN',
  '41': 'GS',
  '42': 'GP',
  '43': 'TW',
  '44': 'FTR',
};

// 0-indexed ESPN lineupSlotId & eligibleSlots
export const SLOT_MAP: Record<number, string> = {
  0: 'PG',
  1: 'SG',
  2: 'SF',
  3: 'PF',
  4: 'C',
  5: 'G',
  6: 'F',
  7: 'SG/SF',
  8: 'G/F',
  9: 'PF/C',
  10: 'F/C',
  11: 'UT',
  12: 'BE',
  13: 'IR',
};

// 1-indexed ESPN player.defaultPositionId
export const DEFAULT_POSITION_MAP: Record<number, string> = {
  1: 'PG',
  2: 'SG',
  3: 'SF',
  4: 'PF',
  5: 'C',
};

export const ACTIVE_SLOT_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
export const BENCH_SLOT_ID = 12;
export const IR_SLOT_ID = 13;

export const PRO_TEAM_MAP: Record<number, string> = {
  0: 'FA',
  1: 'ATL',
  2: 'BOS',
  3: 'NOP',
  4: 'CHI',
  5: 'CLE',
  6: 'DAL',
  7: 'DEN',
  8: 'DET',
  9: 'GSW',
  10: 'HOU',
  11: 'IND',
  12: 'LAC',
  13: 'LAL',
  14: 'MIA',
  15: 'MIL',
  16: 'MIN',
  17: 'BKN',
  18: 'NYK',
  19: 'ORL',
  20: 'PHI',
  21: 'PHX',
  22: 'POR',
  23: 'SAC',
  24: 'SAS',
  25: 'OKC',
  26: 'UTA',
  27: 'WAS',
  28: 'TOR',
  29: 'MEM',
  30: 'CHA',
};

export const PERCENTAGE_STAT_COMPONENTS: Record<
  string,
  { made: string; att: string; label: string }
> = {
  '19': { made: '13', att: '14', label: 'FG%' },
  '20': { made: '15', att: '16', label: 'FT%' },
  '21': { made: '17', att: '18', label: '3P%' },
};

export const INJURY_PLAY_PROBABILITY: Record<string, number> = {
  ACTIVE: 1.0,
  NORMAL: 1.0,
  PROBABLE: 0.85,
  DAY_TO_DAY: 0.65,
  QUESTIONABLE: 0.65,
  DOUBTFUL: 0.2,
  OUT: 0.0,
  INJURY_RESERVE: 0.0,
  SUSPENSION: 0.0,
};

export const NINE_CAT_DEFAULT_IDS = ['19', '20', '17', '0', '6', '3', '2', '1', '11'];

// Standard ESPN default points weights for computing "League Scoring Edge"
export const STANDARD_ESPN_POINTS_WEIGHTS: Record<string, number> = {
  '0': 1, // PTS
  '6': 1, // REB
  '3': 2, // AST
  '2': 4, // STL
  '1': 4, // BLK
  '11': -2, // TO
  '13': 2, // FGM
  '14': -1, // FGA
  '15': 1, // FTM
  '16': -1, // FTA
  '17': 1, // 3PM
};

// Off-night threshold: days with <= 8 NBA games (<= 16 teams playing)
export const OFF_NIGHT_MAX_GAMES = 8;
