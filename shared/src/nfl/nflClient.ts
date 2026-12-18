import embeddedSleeperSnapshot from './data/sleeper1334763363342774272Snapshot.json';
import { DEFAULT_NFL_SEASON, DEFAULT_SLEEPER_LEAGUE_ID } from './nflConstants';
import {
  convertNflToRedraftDemo,
  normalizeEspnFootballBundle,
  normalizeSleeperBundle,
} from './nflNormalizer';
import type {
  NflLeagueMode,
  NflNormalizedLeagueData,
  RawSleeperBundle,
  SleeperLeagueSummary,
} from './nflTypes';

const NFL_CACHE_PREFIX = 'gridironedge_cache_v1_';
const NFL_TTL_MS = 5 * 60 * 1000;
const NFL_COOLDOWN_MS = 30 * 1000;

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
  init?: RequestInit,
  label?: string
): Promise<any> {
  nflSessionApiCalls += 1;
  try {
    const res = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      ...init,
    });
    if (res.status === 404) throw new Error('NOT_FOUND');
    if (res.status === 401 || res.status === 403) throw new Error('PRIVATE_LEAGUE');
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return await res.json();
  } catch (err: any) {
    const msg = err?.message ?? 'network';
    throw new Error(label ? `${label}: ${msg}` : msg);
  }
}

export function getEmbeddedSleeperSnapshot(): RawSleeperBundle {
  return embeddedSleeperSnapshot as unknown as RawSleeperBundle;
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
    const cachedSb = forceRefresh ? null : readNflCache<any>('nfl_sb', NFL_TTL_MS);

    // Core 3 calls (league already fetched + rosters + users) are required;
    // secondary endpoints fail gracefully so one blocked/rate-limited endpoint never aborts live mode!
    const [rosters, users, matchups, tradedPicks, trendingAdd, txCurr, scoreboard] =
      await Promise.all([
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
      ]);

    if (!cachedSb && scoreboard?.events?.length) writeNflCache('nfl_sb', scoreboard);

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

  const [league, freeAgents, scoreboard] = await Promise.all([
    trackedNflFetch(leagueUrl),
    trackedNflFetch(faUrl, { headers: { 'X-Fantasy-Filter': faFilter } }),
    trackedNflFetch(sbUrl),
  ]);

  const raw = {
    capturedAt: new Date().toISOString(),
    leagueId,
    seasonId,
    league,
    freeAgents,
    scoreboard,
  };
  writeNflCache(cacheKey, raw);
  return { data: normalizeEspnFootballBundle(raw, 'live') };
}
