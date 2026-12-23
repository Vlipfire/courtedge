import { computeFantasyPoints } from '../analytics/valuationEngine';

/** One game a player actually appeared in. `stats` uses ESPN stat IDs. */
export interface GameLine {
  scoringPeriodId: number;
  stats: Record<string, number>;
}

export type DriverKey =
  | 'minutes'
  | 'shotVolume'
  | 'shooting'
  | 'rebounds'
  | 'assists'
  | 'stocks'
  | 'turnovers'
  | 'other';

export interface StreakDriver {
  key: DriverKey;
  label: string;
  /** Fantasy points per game this adds (or costs) compared with earlier games. */
  impact: number;
  detail: string;
}

export interface StreakReport {
  trend: 'hot' | 'cold' | 'steady';
  recentGames: number;
  baseGames: number;
  recentAverage: number;
  baseAverage: number;
  change: number;
  drivers: StreakDriver[];
  /** How likely the change is to last, judged by what is causing it. */
  outlook: 'role' | 'mixed' | 'volatile';
  outlookText: string;
}

const MIN_BASE_GAMES = 5;
const WINDOW_SIZES = [3, 4, 5, 6, 7];

const S = {
  pts: '0', blk: '1', stl: '2', ast: '3', reb: '6', to: '11',
  fgm: '13', fga: '14', ftm: '15', fta: '16', tpm: '17', tpa: '18', min: '40',
} as const;

function average(games: GameLine[]): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const g of games) {
    for (const [k, v] of Object.entries(g.stats)) sum[k] = (sum[k] ?? 0) + v;
  }
  for (const k of Object.keys(sum)) sum[k] /= games.length;
  return sum;
}

/**
 * Explains a player's recent form against the rest of their season. The recent window is whichever
 * of the last 3-7 games stands out most, so a new streak isn't diluted. Drivers add up to the change.
 */
export function analyzeStreak(
  games: GameLine[],
  weights: Record<string, number>
): StreakReport | null {
  const played = games
    .filter((g) => (g.stats[S.min] ?? 0) > 0)
    .sort((a, b) => a.scoringPeriodId - b.scoringPeriodId);
  if (played.length < WINDOW_SIZES[0] + MIN_BASE_GAMES) return null;

  const fp = played.map((g) => computeFantasyPoints(g.stats, weights));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  let size = WINDOW_SIZES[0];
  let strongest = -1;
  for (const n of WINDOW_SIZES) {
    if (played.length - n < MIN_BASE_GAMES) break;
    const strength = Math.abs(mean(fp.slice(-n)) - mean(fp.slice(0, -n))) * Math.sqrt(n);
    if (strength > strongest) {
      strongest = strength;
      size = n;
    }
  }

  const now = average(played.slice(-size));
  const before = average(played.slice(0, -size));
  const recentAverage = mean(fp.slice(-size));
  const baseAverage = mean(fp.slice(0, -size));
  const change = recentAverage - baseAverage;
  const w = (id: string) => weights[id] ?? 0;
  const v = (line: Record<string, number>, id: string) => line[id] ?? 0;
  const pct = (line: Record<string, number>, made: string, att: string) =>
    v(line, att) > 0 ? v(line, made) / v(line, att) : 0;

  // What a given number of attempts is worth at given percentages.
  const shootingValue = (
    fga: number, tpa: number, fta: number, fgPct: number, tpPct: number, ftPct: number
  ) => {
    const fgm = fga * fgPct;
    const tpm = tpa * tpPct;
    const ftm = fta * ftPct;
    return (
      w(S.pts) * (2 * fgm + tpm + ftm) + w(S.fgm) * fgm + w(S.fga) * fga +
      w(S.ftm) * ftm + w(S.fta) * fta + w(S.tpm) * tpm + w(S.tpa) * tpa
    );
  };
  const basePct = [pct(before, S.fgm, S.fga), pct(before, S.tpm, S.tpa), pct(before, S.ftm, S.fta)] as const;
  const nowPct = [pct(now, S.fgm, S.fga), pct(now, S.tpm, S.tpa), pct(now, S.ftm, S.fta)] as const;
  const attempts = (line: Record<string, number>, scale = 1) =>
    [v(line, S.fga) * scale, v(line, S.tpa) * scale, v(line, S.fta) * scale] as const;

  // Earlier production stretched or shrunk to the recent minutes: anything beyond this is not just playing time.
  const scale = v(now, S.min) / v(before, S.min);
  const beyondMinutes = (id: string) => w(id) * (v(now, id) - v(before, id) * scale);
  const f = (n: number) => n.toFixed(1);
  const fromTo = (id: string) => `${f(v(before, id))} → ${f(v(now, id))}`;

  const drivers: StreakDriver[] = [
    {
      key: 'minutes', label: 'Minutes', impact: baseAverage * (scale - 1),
      detail: `${f(v(before, S.min))} → ${f(v(now, S.min))} minutes`,
    },
    {
      key: 'shotVolume', label: 'Shot volume',
      impact: shootingValue(...attempts(now), ...basePct) - shootingValue(...attempts(before, scale), ...basePct),
      detail: `${fromTo(S.fga)} shots, ${fromTo(S.fta)} free throws`,
    },
    {
      key: 'shooting', label: 'Shooting accuracy',
      impact: shootingValue(...attempts(now), ...nowPct) - shootingValue(...attempts(now), ...basePct),
      detail: `${Math.round(basePct[0] * 100)}% → ${Math.round(nowPct[0] * 100)}% from the field`,
    },
    { key: 'rebounds', label: 'Rebounding', impact: beyondMinutes(S.reb), detail: `${fromTo(S.reb)} rebounds` },
    { key: 'assists', label: 'Playmaking', impact: beyondMinutes(S.ast), detail: `${fromTo(S.ast)} assists` },
    {
      key: 'stocks', label: 'Steals and blocks', impact: beyondMinutes(S.stl) + beyondMinutes(S.blk),
      detail: `${f(v(before, S.stl) + v(before, S.blk))} → ${f(v(now, S.stl) + v(now, S.blk))} per game`,
    },
    { key: 'turnovers', label: 'Turnovers', impact: beyondMinutes(S.to), detail: `${fromTo(S.to)} turnovers` },
  ];
  const other = change - drivers.reduce((sum, d) => sum + d.impact, 0);
  if (Math.abs(other) >= 0.5) {
    drivers.push({ key: 'other', label: 'Other scoring', impact: other, detail: 'Bonuses and other categories' });
  }
  drivers.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));

  const threshold = Math.max(3, baseAverage * 0.15);
  const trend = change >= threshold ? 'hot' : change <= -threshold ? 'cold' : 'steady';

  // Shooting accuracy, steals and blocks swing the most from game to game.
  const swingy = drivers
    .filter((d) => d.key === 'shooting' || d.key === 'stocks')
    .reduce((sum, d) => sum + d.impact, 0);
  const share = change !== 0 ? swingy / change : 0;
  const outlook = share >= 0.6 ? 'volatile' : share >= 0.3 ? 'mixed' : 'role';
  const outlookText = {
    volatile:
      trend === 'cold'
        ? 'Mostly shooting, steals and blocks, which usually bounce back.'
        : 'Mostly shooting, steals and blocks, which usually cool off.',
    mixed: 'Part role, part steals, blocks and shooting. Expect some of it to fade.',
    role: 'Mostly minutes and role, so it should last as long as the role does.',
  }[outlook];

  return {
    trend, recentGames: size, baseGames: played.length - size,
    recentAverage, baseAverage, change, drivers, outlook, outlookText,
  };
}

export interface TeammateSplit {
  withAverage: number;
  withGames: number;
  withoutAverage: number;
  withoutGames: number;
}

/** The player's average in team games the teammate played versus missed. Null when either side is too small. */
export function splitByTeammate(
  playerGames: GameLine[],
  teammateGames: GameLine[],
  weights: Record<string, number>
): TeammateSplit | null {
  const teammatePlayed = new Set(
    teammateGames.filter((g) => (g.stats[S.min] ?? 0) > 0).map((g) => g.scoringPeriodId)
  );
  const together: number[] = [];
  const apart: number[] = [];
  for (const g of playerGames) {
    if ((g.stats[S.min] ?? 0) <= 0) continue;
    (teammatePlayed.has(g.scoringPeriodId) ? together : apart).push(computeFantasyPoints(g.stats, weights));
  }
  if (together.length < 3 || apart.length < 3) return null;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    withAverage: mean(together), withGames: together.length,
    withoutAverage: mean(apart), withoutGames: apart.length,
  };
}
