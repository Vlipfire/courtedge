import compactPlayersRaw from './data/nflPlayersCompact.json';
import embeddedSleeperSnapshot from './data/sleeper1334763363342774272Snapshot.json';
import {
  DEFAULT_NFL_SEASON,
  DEFAULT_SLEEPER_LEAGUE_ID,
  ESPN_NFL_PRO_TEAM_MAP,
} from './nflConstants';
import {
  convertNflToRedraftDemo,
  normalizeEspnFootballBundle,
  normalizeSleeperBundle,
} from './nflNormalizer';
import type {
  FantasyCalcEntry,
  FantasyCalcMarketData,
  NflLeagueMode,
  NflNormalizedLeagueData,
  RawSleeperBundle,
  SleeperLeagueSummary,
} from './nflTypes';
import { getHttpTransport } from '../transport/httpTransport';

const NFL_CACHE_PREFIX = 'gridironedge_cache_v2_';
const NFL_TTL_MS = 5 * 60 * 1000;
const NFL_STATS_TTL_MS = 6 * 60 * 60 * 1000;
const NFL_PROJ_TTL_MS = 60 * 60 * 1000;
const NFL_FC_TTL_MS = 6 * 60 * 60 * 1000;
const NFL_COOLDOWN_MS = 30 * 1000;

const COMPACT_PLAYER_IDS = Object.keys(compactPlayersRaw as Record<string, unknown>);
const NFL_TEAM_ABBREVS = Object.values(ESPN_NFL_PRO_TEAM_MAP).filter((t) => t !== 'FA');

let nflSessionApiCalls = 0;
let lastNflForceRefreshAt = 0;

export function getNflSessionApiCalls(): number {
  return nflSessionApiCalls;
}

function readNflCache<T>(key: string, ttlMs: number): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(NFL_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; data: T };
    if (Date.now() - parsed.savedAt > ttlMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeNflCache<T>(key: string, data: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      NFL_CACHE_PREFIX + key,
      JSON.stringify({ savedAt: Date.now(), data })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function trackedNflFetch(
  url: string,
  init: { headers?: Record<string, string> } = {},
  label?: string
): Promise<any> {
  nflSessionApiCalls += 1;
  try {
    const res = await getHttpTransport().request({ url, headers: init.headers });
    if (res.status === 404) throw new Error('NOT_FOUND');
    if (res.status === 401 || res.status === 403) throw new Error('PRIVATE_LEAGUE');
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP_${res.status}`);
    return JSON.parse(res.body);
  } catch (err: any) {
    const msg = err?.message ?? 'network';
    throw new Error(label ? `${label}: ${msg}` : msg);
  }
}

export function getEmbeddedSleeperSnapshot(): RawSleeperBundle {
  return embeddedSleeperSnapshot as unknown as RawSleeperBundle;
}

export function parseFantasyCalcMarket(
  raw: any[],
  meta: { numQbs: 1 | 2; numTeams: number; ppr: number }
): FantasyCalcMarketData {
  const bySleeperId: Record<string, FantasyCalcEntry> = {};
  const byEspnId: Record<string, FantasyCalcEntry> = {};
  const byName: Record<string, FantasyCalcEntry> = {};
  const picks: Record<string, number> = {};
  let maxDynastyValue = 0;
  let maxRedraftValue = 0;

  for (const item of Array.isArray(raw) ? raw : []) {
    const pl = item?.player;
    if (!pl?.name) continue;
    const val = Number(item.value ?? 0);
    const rVal = Number(item.redraftValue ?? 0);
    const pos = String(pl.position ?? '').toUpperCase();

    if (pos === 'PICK') {
      // Parse names like "2027 1st (Early)", "2027 1st (Mid)", "2027 1st (Late)", "2028 1st", "2029 2nd"
      const m = String(pl.name).match(/(\d{4})\s+(\d)(?:st|nd|rd|th)(?:\s*\((Early|Mid|Late)\))?/i);
      if (m && val > 0) {
        const yr = m[1];
        const rd = m[2];
        const tier = m[3] ? m[3].toUpperCase() : 'ANY';
        picks[`${yr}-R${rd}-${tier}`] = Math.round(val);
      }
      continue;
    }

    if (val > maxDynastyValue) maxDynastyValue = val;
    if (rVal > maxRedraftValue) maxRedraftValue = rVal;

    const entry: FantasyCalcEntry = {
      sleeperId: pl.sleeperId ? String(pl.sleeperId) : null,
      espnId: pl.espnId ? String(pl.espnId) : null,
      name: String(pl.name),
      position: pos,
      dynastyValue: Math.round(val),
      redraftValue: Math.round(rVal),
      overallRank: Number(item.overallRank ?? 999),
      positionRank: Number(item.positionRank ?? 999),
      trend30Day: Math.round(Number(item.trend30Day ?? 0)),
      age: pl.maybeAge != null && Number.isFinite(Number(pl.maybeAge)) ? Math.round(Number(pl.maybeAge)) : null,
      team: pl.maybeTeam ? String(pl.maybeTeam) : null,
    };

    if (entry.sleeperId) bySleeperId[entry.sleeperId] = entry;
    if (entry.espnId) byEspnId[entry.espnId] = entry;
    byName[entry.name.toLowerCase()] = entry;
  }

  return {
    fetchedAt: new Date().toISOString(),
    numQbs: meta.numQbs,
    numTeams: meta.numTeams,
    ppr: meta.ppr,
    maxDynastyValue: maxDynastyValue || 10000,
    maxRedraftValue: maxRedraftValue || 10000,
    bySleeperId,
    byEspnId,
    byName,
    picks,
  };
}

export async function fetchFantasyCalcCached(opts: {
  numQbs: 1 | 2;
  numTeams: number;
  ppr: number;
  forceRefresh?: boolean;
}): Promise<FantasyCalcMarketData | null> {
  const numTeams = Math.max(8, Math.min(16, Math.round(opts.numTeams || 10)));
  const pprParam = opts.ppr >= 0.75 ? 1 : opts.ppr >= 0.25 ? 0.5 : 0;
  const cacheKey = `fc_${opts.numQbs}qb_${numTeams}t_${pprParam}ppr`;
  if (!opts.forceRefresh) {
    const cached = readNflCache<FantasyCalcMarketData>(cacheKey, NFL_FC_TTL_MS);
    if (cached) return cached;
  }
  try {
    const url = `https://api.fantasycalc.com/values/current?isDynasty=true&numQbs=${opts.numQbs}&numTeams=${numTeams}&ppr=${pprParam}`;
    const raw = await trackedNflFetch(url, undefined, 'fantasycalc');
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const parsed = parseFantasyCalcMarket(raw, {
      numQbs: opts.numQbs,
      numTeams,
      ppr: pprParam,
    });
    writeNflCache(cacheKey, parsed);
    return parsed;
  } catch {
    return readNflCache<FantasyCalcMarketData>(cacheKey, 24 * 60 * 60 * 1000);
  }
}

export function pruneSleeperStatMap(
  raw: Record<string, any> | null | undefined,
  keepPlayerIds: Set<string>,
  scoringKeys: Set<string>
): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const pid of keepPlayerIds) {
    const src = raw[pid];
    if (!src || typeof src !== 'object') continue;
    const slim: Record<string, number> = {};
    let hasAny = false;
    for (const k of scoringKeys) {
      const v = src[k];
      if (typeof v === 'number' && v !== 0) {
        slim[k] = v;
        hasAny = true;
      }
    }
    if (hasAny) out[pid] = slim;
  }
  return out;
}

export async function lookupSleeperUserLeagues(
  username: string,
  season: string = DEFAULT_NFL_SEASON
): Promise<SleeperLeagueSummary[]> {
  const clean = username.trim();
  if (!clean) return [];
  const user = await trackedNflFetch(
    `https://api.sleeper.app/v1/user/${encodeURIComponent(clean)}`
  );
  if (!user?.user_id) throw new Error(`Sleeper user "${clean}" not found.`);
  const leagues: any[] = await trackedNflFetch(
    `https://api.sleeper.app/v1/user/${user.user_id}/leagues/nfl/${season}`
  );
  return (leagues ?? []).map((lg) => {
    const t = Number(lg.settings?.type ?? 0);
    const mode: NflLeagueMode = t === 2 ? 'DYNASTY' : t === 1 ? 'KEEPER' : 'REDRAFT';
    const slots: string[] = lg.roster_positions ?? [];
    return {
      leagueId: String(lg.league_id),
      name: String(lg.name ?? 'Sleeper League'),
      season: String(lg.season ?? season),
      mode,
      totalRosters: Number(lg.total_rosters ?? 10),
      isSuperflex:
        slots.includes('SUPER_FLEX') ||
        slots.filter((s) => s === 'QB').length >= 2,
    };
  });
}

export async function loadSleeperLeague(
  leagueId: string = DEFAULT_SLEEPER_LEAGUE_ID,
  opts?: { forceRefresh?: boolean; redraftDemo?: boolean }
): Promise<{ data: NflNormalizedLeagueData; warning?: string }> {
  const forceRefresh = Boolean(opts?.forceRefresh);
  const cacheKey = `sleeper_${leagueId}`;

  if (forceRefresh) {
    const rem = NFL_COOLDOWN_MS - (Date.now() - lastNflForceRefreshAt);
    if (rem > 0) {
      const cached = readNflCache<RawSleeperBundle>(cacheKey, 60 * 60 * 1000);
      if (cached) {
        const norm = normalizeSleeperBundle(cached, 'cache');
        return {
          data: opts?.redraftDemo ? convertNflToRedraftDemo(norm) : norm,
          warning: `Refresh cooldown active (${Math.ceil(rem / 1000)}s remaining).`,
        };
      }
    }
    lastNflForceRefreshAt = Date.now();
  }

  if (!forceRefresh) {
    const cached = readNflCache<RawSleeperBundle>(cacheKey, NFL_TTL_MS);
    if (cached) {
      const norm = normalizeSleeperBundle(cached, 'cache');
      return {
        data: opts?.redraftDemo ? convertNflToRedraftDemo(norm) : norm,
      };
    }
  }

  try {
    const league = await trackedNflFetch(
      `https://api.sleeper.app/v1/league/${leagueId}`,
      undefined,
      'league'
    );
    const currentWeek = Number(league?.settings?.leg ?? 15);
    const season = String(league?.season ?? DEFAULT_NFL_SEASON);
    const projWeek = Math.max(1, Math.min(18, currentWeek));
    const rawSlots: string[] = Array.isArray(league?.roster_positions)
      ? league.roster_positions
      : [];
    const starterSlots = rawSlots.filter((s) => s !== 'BN' && s !== 'IR' && s !== 'TAXI');
    const isSuperflex =
      starterSlots.includes('SUPER_FLEX') ||
      starterSlots.filter((s) => s === 'QB').length >= 2;
    const numQbs: 1 | 2 = isSuperflex ? 2 : 1;
    const numTeams = Number(league?.total_rosters ?? 10);
    const ppr = Number(league?.scoring_settings?.rec ?? 1.0);

    const cachedSb = forceRefresh ? null : readNflCache<any>('nfl_sb', NFL_TTL_MS);
    const statsCacheKey = `sleeper_stats_${season}`;
    const projCacheKey = `sleeper_proj_${season}_w${projWeek}`;
    const cachedStats = forceRefresh
      ? null
      : readNflCache<Record<string, Record<string, number>>>(statsCacheKey, NFL_STATS_TTL_MS);
    const cachedProj = forceRefresh
      ? null
      : readNflCache<Record<string, Record<string, number>>>(projCacheKey, NFL_PROJ_TTL_MS);

    // Core 3 calls (league already fetched + rosters + users) are required;
    // secondary endpoints fail gracefully so one blocked/rate-limited endpoint never aborts live mode!
    const [
      rosters,
      users,
      matchups,
      tradedPicks,
      trendingAdd,
      txCurr,
      scoreboard,
      rawSeasonStats,
      rawWeekProj,
      fantasyCalc,
    ] = await Promise.all([
      trackedNflFetch(
        `https://api.sleeper.app/v1/league/${leagueId}/rosters`,
        undefined,
        'rosters'
      ),
      trackedNflFetch(
        `https://api.sleeper.app/v1/league/${leagueId}/users`,
        undefined,
        'users'
      ),
      trackedNflFetch(
        `https://api.sleeper.app/v1/league/${leagueId}/matchups/${currentWeek}`,
        undefined,
        'matchups'
      ).catch(() => []),
      trackedNflFetch(
        `https://api.sleeper.app/v1/league/${leagueId}/traded_picks`,
        undefined,
        'traded_picks'
      ).catch(() => []),
      trackedNflFetch(
        `https://api.sleeper.app/v1/players/nfl/trending/add?lookback_hours=24&limit=50`,
        undefined,
        'trending'
      ).catch(() => []),
      trackedNflFetch(
        `https://api.sleeper.app/v1/league/${leagueId}/transactions/${currentWeek}`,
        undefined,
        'transactions'
      ).catch(() => []),
      cachedSb
        ? Promise.resolve(cachedSb)
        : trackedNflFetch(
            `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard`,
            undefined,
            'scoreboard'
          ).catch(() => ({ events: [] })),
      cachedStats
        ? Promise.resolve(null)
        : trackedNflFetch(
            `https://api.sleeper.app/v1/stats/nfl/regular/${season}`,
            undefined,
            'stats'
          ).catch(() => null),
      cachedProj
        ? Promise.resolve(null)
        : trackedNflFetch(
            `https://api.sleeper.app/v1/projections/nfl/regular/${season}/${projWeek}`,
            undefined,
            'projections'
          ).catch(() => null),
      fetchFantasyCalcCached({ numQbs, numTeams, ppr, forceRefresh }),
    ]);

    if (!cachedSb && scoreboard?.events?.length) writeNflCache('nfl_sb', scoreboard);

    // Prune Sleeper stats & projections to keep localStorage well under Safari's 5 MB quota
    const keepIds = new Set<string>([...COMPACT_PLAYER_IDS, ...NFL_TEAM_ABBREVS]);
    for (const r of Array.isArray(rosters) ? rosters : []) {
      for (const arr of [r?.players, r?.taxi, r?.reserve]) {
        if (Array.isArray(arr)) {
          for (const pid of arr) if (pid) keepIds.add(String(pid));
        }
      }
    }
    for (const t of Array.isArray(trendingAdd) ? trendingAdd : []) {
      if (t?.player_id) keepIds.add(String(t.player_id));
    }
    const scoringKeys = new Set<string>([
      'gp',
      'rec',
      'pts_ppr',
      'pts_half_ppr',
      'pts_std',
      ...Object.keys(league?.scoring_settings ?? {}),
    ]);

    const seasonStats =
      cachedStats ??
      (rawSeasonStats ? pruneSleeperStatMap(rawSeasonStats, keepIds, scoringKeys) : undefined);
    const weekProjections =
      cachedProj ??
      (rawWeekProj ? pruneSleeperStatMap(rawWeekProj, keepIds, scoringKeys) : undefined);

    if (!cachedStats && seasonStats && Object.keys(seasonStats).length > 0) {
      writeNflCache(statsCacheKey, seasonStats);
    }
    if (!cachedProj && weekProjections && Object.keys(weekProjections).length > 0) {
      writeNflCache(projCacheKey, weekProjections);
    }

    const bundle: RawSleeperBundle = {
      capturedAt: new Date().toISOString(),
      leagueId,
      currentWeek,
      league,
      rosters: Array.isArray(rosters) ? rosters : [],
      users: Array.isArray(users) ? users : [],
      matchups: Array.isArray(matchups) ? matchups : [],
      tradedPicks: Array.isArray(tradedPicks) ? tradedPicks : [],
      trendingAdd: Array.isArray(trendingAdd) ? trendingAdd : [],
      transactions: Array.isArray(txCurr) ? txCurr : [],
      scoreboard: scoreboard ?? { events: [] },
      seasonStats,
      weekProjections,
      fantasyCalc,
    };
    writeNflCache(cacheKey, bundle);
    const norm = normalizeSleeperBundle(bundle, 'live');
    return { data: opts?.redraftDemo ? convertNflToRedraftDemo(norm) : norm };
  } catch (err: any) {
    const fallback = getEmbeddedSleeperSnapshot();
    const norm = normalizeSleeperBundle(fallback, 'snapshot');
    return {
      data: opts?.redraftDemo ? convertNflToRedraftDemo(norm) : norm,
      warning: `Could not reach live Sleeper (${err?.message ?? 'network'}). Showing embedded Durin's Folk snapshot.`,
    };
  }
}

export async function loadEspnFootballLeague(
  leagueId: number,
  seasonId: number = Number(DEFAULT_NFL_SEASON),
  opts?: { forceRefresh?: boolean }
): Promise<{ data: NflNormalizedLeagueData; warning?: string }> {
  const cacheKey = `espn_ffl_${seasonId}_${leagueId}`;
  if (!opts?.forceRefresh) {
    const cached = readNflCache<any>(cacheKey, NFL_TTL_MS);
    if (cached) {
      return { data: normalizeEspnFootballBundle(cached, 'cache') };
    }
  }

  const leagueUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mMatchupScore&view=mStatus`;
  const faUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=kona_player_info`;
  const sbUrl = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard`;
  const faFilter = JSON.stringify({
    players: {
      filterStatus: { value: ['FREEAGENT', 'WAIVERS'] },
      limit: 80,
      offset: 0,
      sortPercOwned: { sortAsc: false, sortPriority: 1 },
    },
  });

  const [league, freeAgents, scoreboard, fantasyCalc] = await Promise.all([
    trackedNflFetch(leagueUrl, undefined, 'espn-league'),
    trackedNflFetch(faUrl, { headers: { 'X-Fantasy-Filter': faFilter } }, 'espn-fa'),
    trackedNflFetch(sbUrl, undefined, 'scoreboard').catch(() => ({ events: [] })),
    fetchFantasyCalcCached({
      numQbs: 1,
      numTeams: 10,
      ppr: 1,
      forceRefresh: opts?.forceRefresh,
    }),
  ]);

  const raw = {
    capturedAt: new Date().toISOString(),
    leagueId,
    seasonId,
    league,
    freeAgents,
    scoreboard,
    fantasyCalc,
  };
  writeNflCache(cacheKey, raw);
  return { data: normalizeEspnFootballBundle(raw, 'live') };
}
