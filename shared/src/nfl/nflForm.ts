import type { NflPosition } from './nflConstants';
import { scoreSleeperStatLine } from './nflNormalizer';

/** One game a player appeared in. `stats` uses Sleeper's stat names. */
export interface NflGame {
  week: number;
  opponent: string;
  isAway: boolean;
  stats: Record<string, number>;
  points: number;
  /** 0-1, or null when snap counts are missing. */
  snapShare: number | null;
  targetShare: number | null;
  carryShare: number | null;
}

export interface NflFormDriver {
  key: 'targets' | 'carries' | 'attempts' | 'efficiency' | 'touchdowns' | 'turnovers' | 'other';
  label: string;
  /** Fantasy points per game this adds (or costs) compared with earlier games. */
  impact: number;
  detail: string;
}

export interface NflFormReport {
  trend: 'hot' | 'cold' | 'steady';
  recentGames: number;
  recentAverage: number;
  baseAverage: number;
  change: number;
  drivers: NflFormDriver[];
  outlookText: string;
}

export interface NflUsage {
  recentGames: number;
  rows: Array<{ label: string; season: number; recent: number; unit: '%' | '' }>;
}

export interface NflScoringRange {
  low: number;
  median: number;
  high: number;
}

/** ESPN football only exposes a few scoring values here, so the rest use ESPN's defaults. */
export const ESPN_DEFAULT_SCORING: Record<string, number> = {
  pass_yd: 0.04, pass_td: 4, pass_int: -2, pass_2pt: 2,
  rush_yd: 0.1, rush_td: 6, rush_2pt: 2,
  rec: 1, rec_yd: 0.1, rec_td: 6, rec_2pt: 2, fum_lost: -2,
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const fmt = (n: number) => n.toFixed(1);

export function parseNflGames(
  rawWeeks: any,
  rawTeamWeeks: any,
  scoring: Record<string, number>,
  position: NflPosition
): NflGame[] {
  const share = (part: number | undefined, whole: number | undefined) =>
    whole ? (part ?? 0) / whole : null;
  return Object.values(rawWeeks ?? {})
    .filter((w: any) => {
      const s = w?.stats;
      if (!s || !(s.gp > 0)) return false;
      // Sleeper marks active players who never got on the field as having a game played.
      return position === 'DEF' || position === 'K' || (s.off_snp ?? 0) > 0;
    })
    .map((w: any): NflGame => {
      const s: Record<string, number> = w.stats;
      const team = rawTeamWeeks?.[String(w.week)]?.stats;
      const sameTeam = team && rawTeamWeeks[String(w.week)].opponent === w.opponent;
      const simple = position === 'K' || position === 'DEF';
      const hasOwnScoring = Object.keys(scoring).some((k) => /^(fgm|xpm|sack|pts_allow)/.test(k));
      return {
        week: Number(w.week),
        opponent: String(w.opponent ?? ''),
        isAway: Boolean(w.is_away_team),
        stats: s,
        points: simple && !hasOwnScoring ? Number(s.pts_std ?? 0) : scoreSleeperStatLine(s, scoring, position),
        snapShare: share(s.off_snp, s.tm_off_snp),
        targetShare: sameTeam ? share(s.rec_tgt, team.rec_tgt) : null,
        carryShare: sameTeam ? share(s.rush_att, team.rush_att) : null,
      };
    })
    .sort((a, b) => a.week - b.week);
}

/** Points from every scoring key matching a pattern. */
function pointsFrom(stats: Record<string, number>, scoring: Record<string, number>, keys: RegExp): number {
  let total = 0;
  for (const [k, weight] of Object.entries(scoring)) {
    if (keys.test(k)) total += (stats[k] ?? 0) * weight;
  }
  return total;
}

const TD = /_td$/;
const TURNOVER = /^(pass_int|fum|fum_lost)$/;
const KINDS = [
  { key: 'targets', att: 'rec_tgt', label: 'Targets', unit: 'targets', one: 'target', scored: /^(rec|rec_yd|rec_fd|rec_0_4|rec_5_9|rec_10_19|rec_20_29|rec_30_39|rec_40p|bonus_rec_(te|wr|rb))$/ },
  { key: 'carries', att: 'rush_att', label: 'Carries', unit: 'carries', one: 'carry', scored: /^(rush_yd|rush_att|rush_fd)$/ },
  { key: 'attempts', att: 'pass_att', label: 'Pass attempts', unit: 'attempts', one: 'attempt', scored: /^(pass_yd|pass_att|pass_cmp|pass_inc|pass_fd)$/ },
] as const;

/**
 * Compares the last 2-4 games (whichever stands out most) with the rest of the season and splits the
 * difference into opportunity, efficiency, touchdowns and turnovers. Drivers add up to the change.
 */
export function analyzeNflForm(
  games: NflGame[],
  scoring: Record<string, number>,
  position: NflPosition
): NflFormReport | null {
  const MIN_BASE = 3;
  if (games.length < 2 + MIN_BASE) return null;
  const pts = games.map((g) => g.points);
  let size = 2;
  let strongest = -1;
  for (const n of [2, 3, 4]) {
    if (games.length - n < MIN_BASE) break;
    const strength = Math.abs(mean(pts.slice(-n)) - mean(pts.slice(0, -n))) * Math.sqrt(n);
    if (strength > strongest) {
      strongest = strength;
      size = n;
    }
  }
  const now = games.slice(-size);
  const before = games.slice(0, -size);
  const recentAverage = mean(now.map((g) => g.points));
  const baseAverage = mean(before.map((g) => g.points));
  const change = recentAverage - baseAverage;
  const avg = (gs: NflGame[], f: (g: NflGame) => number) => mean(gs.map(f));
  const stat = (gs: NflGame[], k: string) => avg(gs, (g) => g.stats[k] ?? 0);

  const drivers: NflFormDriver[] = [];
  if (position !== 'K' && position !== 'DEF') {
    let efficiency = 0;
    let main = { volume: 0, detail: '' };
    for (const kind of KINDS) {
      const volNow = stat(now, kind.att);
      const volBefore = stat(before, kind.att);
      if (volNow < 0.5 && volBefore < 0.5) continue;
      const valNow = avg(now, (g) => pointsFrom(g.stats, scoring, kind.scored));
      const valBefore = avg(before, (g) => pointsFrom(g.stats, scoring, kind.scored));
      // With almost no earlier attempts there is no meaningful rate to compare, so call it all volume.
      const rate = volBefore >= 0.5 ? valBefore / volBefore : volNow > 0 ? valNow / volNow : 0;
      const volumeImpact = (volNow - volBefore) * rate;
      drivers.push({
        key: kind.key, label: kind.label, impact: volumeImpact,
        detail: `${fmt(volBefore)} → ${fmt(volNow)} ${kind.unit} a game`,
      });
      efficiency += valNow - valBefore - volumeImpact;
      if (volNow + volBefore > main.volume) {
        const yards = kind.att.replace(/_(tgt|att)$/, '_yd');
        const per = (gs: NflGame[], vol: number) => (vol > 0 ? stat(gs, yards) / vol : 0);
        main = {
          volume: volNow + volBefore,
          detail: `${fmt(per(before, volBefore))} → ${fmt(per(now, volNow))} yards per ${kind.one}`,
        };
      }
    }
    drivers.push({ key: 'efficiency', label: 'Efficiency', impact: efficiency, detail: main.detail });
    const tds = (gs: NflGame[]) => avg(gs, (g) => (g.stats.rush_td ?? 0) + (g.stats.rec_td ?? 0) + (g.stats.pass_td ?? 0));
    const tdPoints = (gs: NflGame[]) => avg(gs, (g) => pointsFrom(g.stats, scoring, TD));
    drivers.push({
      key: 'touchdowns', label: 'Touchdowns', impact: tdPoints(now) - tdPoints(before),
      detail: `${fmt(tds(before))} → ${fmt(tds(now))} a game`,
    });
    const lost = (gs: NflGame[]) => avg(gs, (g) => (g.stats.pass_int ?? 0) + (g.stats.fum_lost ?? 0));
    const lostPoints = (gs: NflGame[]) => avg(gs, (g) => pointsFrom(g.stats, scoring, TURNOVER));
    drivers.push({
      key: 'turnovers', label: 'Turnovers', impact: lostPoints(now) - lostPoints(before),
      detail: `${fmt(lost(before))} → ${fmt(lost(now))} a game`,
    });
    const other = change - drivers.reduce((sum, d) => sum + d.impact, 0);
    if (Math.abs(other) >= 0.5) {
      drivers.push({ key: 'other', label: 'Other scoring', impact: other, detail: 'Yardage bonuses, two-point plays and returns' });
    }
    drivers.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  }

  const threshold = Math.max(3, baseAverage * 0.2);
  const trend = change >= threshold ? 'hot' : change <= -threshold ? 'cold' : 'steady';
  const swingy = drivers
    .filter((d) => d.key === 'touchdowns' || d.key === 'turnovers' || d.key === 'efficiency')
    .reduce((sum, d) => sum + d.impact, 0);
  const portion = change !== 0 ? swingy / change : 0;
  const outlookText =
    drivers.length === 0
      ? 'Kickers and defenses swing a lot from week to week.'
      : portion >= 0.7
        ? trend === 'cold'
          ? 'Mostly touchdowns and efficiency, which often bounce back while the workload holds.'
          : 'Mostly touchdowns and efficiency, which are hard to keep up.'
        : portion >= 0.35
          ? 'Part workload, part touchdowns and efficiency.'
          : trend === 'cold'
            ? 'Mostly a smaller workload, which is harder to shake than bad luck.'
            : 'Mostly a bigger workload, so it should last as long as the role does.';
  return { trend, recentGames: size, recentAverage, baseAverage, change, drivers, outlookText };
}

/** Season averages next to the last three games, for the stats that matter at each position. */
export function summarizeUsage(games: NflGame[], position: NflPosition): NflUsage | null {
  if (games.length === 0 || position === 'K' || position === 'DEF') return null;
  const recent = games.slice(-3);
  const row = (label: string, f: (g: NflGame) => number | null, unit: '%' | '' = '') => {
    const of = (gs: NflGame[]) => {
      const xs = gs.map(f).filter((x): x is number => x !== null);
      return xs.length ? mean(xs) * (unit === '%' ? 100 : 1) : null;
    };
    const season = of(games);
    const last = of(recent);
    return season === null || last === null ? null : { label, season, recent: last, unit };
  };
  const s = (k: string) => (g: NflGame) => g.stats[k] ?? 0;
  const receiving = [
    row('Targets', s('rec_tgt')),
    row('Target share', (g) => g.targetShare, '%'),
  ];
  const rows = [
    row('Snaps played', (g) => g.snapShare, '%'),
    ...(position === 'QB'
      ? [row('Pass attempts', s('pass_att')), row('Passing yards', s('pass_yd')), row('Rushing yards', s('rush_yd')), row('Times sacked', s('pass_sack'))]
      : position === 'RB'
        ? [row('Carries', s('rush_att')), row('Carry share', (g) => g.carryShare, '%'), ...receiving, row('Red-zone chances', (g) => (g.stats.rush_rz_att ?? 0) + (g.stats.rec_rz_tgt ?? 0))]
        : [...receiving, row('Air yards', s('rec_air_yd')), row('Red-zone targets', s('rec_rz_tgt'))]),
  ].filter((r): r is NonNullable<typeof r> => r !== null);
  return { recentGames: recent.length, rows };
}

/** A typical bad, middle and good week: the 20th, 50th and 80th percentile scores. */
export function scoringRange(games: NflGame[]): NflScoringRange | null {
  if (games.length < 4) return null;
  const sorted = games.map((g) => g.points).sort((a, b) => a - b);
  const at = (q: number) => {
    const i = (sorted.length - 1) * q;
    const lo = Math.floor(i);
    return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
  };
  return { low: at(0.2), median: at(0.5), high: at(0.8) };
}

/** Defenses ranked by points allowed to a position. 1 gives up the most, so it is the best matchup. */
export function rankMatchups(rawSeasonStats: any, teams: string[], position: NflPosition): Map<string, number> {
  const stat = `fan_pts_allow_${position.toLowerCase()}`;
  const perGame = teams
    .map((t) => ({ t, s: rawSeasonStats?.[t] }))
    .filter((x) => x.s?.gp > 0 && x.s[stat] > 0)
    .map((x) => ({ t: x.t, v: x.s[stat] / x.s.gp }))
    .sort((a, b) => b.v - a.v);
  return new Map(perGame.map((x, i) => [x.t, i + 1]));
}
