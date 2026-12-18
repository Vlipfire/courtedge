import type { NflNormalizedTeam } from './nflTypes';

export interface RookieTierEntry {
  pickRange: string;
  tierName: string;
  targetProfiles: string;
  dynastyValueRange: string;
  tepNote: string;
}

export const ROOKIE_2027_TIER_BOARD: RookieTierEntry[] = [
  {
    pickRange: '1.01 – 1.03',
    tierName: 'Tier 1 · Blue-Chip Cornerstones',
    targetProfiles: 'Alpha WR1 (Jeremiah Smith / Ryan Williams tier) or 3-down Workhorse RB1',
    dynastyValueRange: '6,800 – 7,600',
    tepNote: 'In 1QB + 3 FLEX, elite WR1s hold value longest; take generational talent over positional need.',
  },
  {
    pickRange: '1.04 – 1.06',
    tierName: 'Tier 2 · High-Floor Impact Starters',
    targetProfiles: 'Round 1 NFL Draft WRs, Day 1/2 Pass-Catching RBs, Elite TE1 (1.5 PPR TEP!)',
    dynastyValueRange: '5,200 – 6,400',
    tepNote: 'In 1.5 PPR TEP, a top-15 NFL draft pick TE jumps into this tier immediately.',
  },
  {
    pickRange: '1.07 – 1.10',
    tierName: 'Tier 3 · Late 1st Upside / Pivot Zone',
    targetProfiles: 'Day 2 RBs in high-powered offenses, Slot/PPR WRs, Top 5-pt Pass TD QB1',
    dynastyValueRange: '4,000 – 5,000',
    tepNote: 'Prime trade-up or trade-out zone for Contenders seeking proven FLEX hammers.',
  },
  {
    pickRange: '2.01 – 2.10',
    tierName: 'Tier 4 · Value & Taxi Squad Gold',
    targetProfiles: 'High-athleticism Day 2/3 WRs, RB handcuffs with path to volume, Athletic TEs',
    dynastyValueRange: '1,900 – 3,300',
    tepNote: 'Ideal for filling Durin’s Folk’s 4 Taxi slots with ascending 21–22yo profiles.',
  },
  {
    pickRange: '3rd – 4th Rd',
    tierName: 'Tier 5 · Dart Throws & Stashes',
    targetProfiles: 'Backup RBs one injury away, athletic vertical WRs, developmental QBs',
    dynastyValueRange: '350 – 1,500',
    tepNote: 'Package 3rds/4ths to move up in Round 2 or as trade grease.',
  },
];

// Standard NFL Bye Weeks (weeks 5..14) for Redraft & Playoff Prep
export const NFL_TEAM_BYE_WEEK: Record<string, number> = {
  DET: 5, LAC: 5, PHI: 5, TEN: 5,
  KC: 6, LAR: 6, MIA: 6, MIN: 6,
  CHI: 7, DAL: 7,
  PIT: 9, SF: 9,
  CLE: 10, GB: 10, LV: 10, SEA: 10,
  ARI: 11, CAR: 11, NYG: 11, TB: 11,
  ATL: 12, BUF: 12, CIN: 12, JAX: 12, NO: 12, NYJ: 12,
  BAL: 14, DEN: 14, HOU: 14, IND: 14, NE: 14, WAS: 14,
};

export interface ByeWeekConflictRow {
  week: number;
  playersOnBye: Array<{ id: string; fullName: string; position: string; team: string; isStarter: boolean }>;
  starterCount: number;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
}

export function buildByeWeekConflictMatrix(
  team: NflNormalizedTeam
): ByeWeekConflictRow[] {
  const byWeek = new Map<number, ByeWeekConflictRow['playersOnBye']>();
  for (const p of team.players) {
    if (p.isTaxi || p.isIR || p.position === 'K' || p.position === 'DEF') continue;
    const w = NFL_TEAM_BYE_WEEK[p.team];
    if (!w) continue;
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w)!.push({
      id: p.id,
      fullName: p.fullName,
      position: p.position,
      team: p.team,
      isStarter: p.isStarter,
    });
  }

  return Array.from(byWeek.entries())
    .map(([week, playersOnBye]) => {
      const starterCount = playersOnBye.filter((p) => p.isStarter).length;
      const severity: ByeWeekConflictRow['severity'] =
        starterCount >= 3 ? 'HIGH' : starterCount >= 2 ? 'MEDIUM' : 'LOW';
      return { week, playersOnBye, starterCount, severity };
    })
    .sort((a, b) => a.week - b.week);
}

/**
 * Parses KeepTradeCut / FantasyCalc CSV ("Player Name,Value") or JSON object
 * into a lowercase player-name -> dynasty value (0..9999) lookup.
 */
export function parseCustomMarketValuesCsv(input: string): Record<string, number> {
  const trimmed = input.trim();
  if (!trimmed) return {};
  const result: Record<string, number> = {};

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, number>;
      for (const [k, v] of Object.entries(parsed)) {
        const num = Number(v);
        if (k && Number.isFinite(num) && num > 0) {
          result[k.trim().toLowerCase()] = Math.min(9999, Math.round(num));
        }
      }
      return result;
    } catch {
      return {};
    }
  }

  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    const parts = line.split(',').map((s) => s.replace(/^"|"$/g, '').trim());
    if (parts.length < 2) continue;
    const name = parts[0].toLowerCase();
    const val = Number(parts[1]);
    if (!name || name === 'player' || name === 'name' || !Number.isFinite(val) || val <= 0) {
      continue;
    }
    result[name] = Math.min(9999, Math.round(val));
  }
  return result;
}
