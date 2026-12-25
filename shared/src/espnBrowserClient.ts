import { DEFAULT_LEAGUE_ID, DEFAULT_SEASON_ID } from './constants';
import embeddedSnapshot from './data/league174724Snapshot.json';
import {
  convertToNineCatDemo,
  normalizeEspnBundle,
  normalizeSingleEspnPlayer,
} from './normalizer';
import { getHttpTransport } from './transport/httpTransport';
import type { NormalizedLeagueData, NormalizedPlayer, RawEspnBundle } from './types';

const CACHE_PREFIX = 'courtedge_cache_v1_';
const LEAGUE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SCHEDULE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REFRESH_COOLDOWN_MS = 30 * 1000; // 30 seconds

let sessionApiCalls = 0;
let lastForceRefreshAt = 0;

export function getSessionApiCalls(): number {
  return sessionApiCalls;
}

export function getRefreshCooldownRemainingMs(): number {
  const elapsed = Date.now() - lastForceRefreshAt;
  return Math.max(0, REFRESH_COOLDOWN_MS - elapsed);
}

interface CacheEntry<T> {
  savedAt: number;
  data: T;
}

function readCache<T>(key: string, ttlMs: number): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > ttlMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entry: CacheEntry<T> = { savedAt: Date.now(), data };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore quota errors in restricted browsers
  }
}

async function trackedFetchJson(
  url: string,
  init: { headers?: Record<string, string> } = {}
): Promise<any> {
  sessionApiCalls += 1;
  const res = await getHttpTransport().request({ url, headers: init.headers });
  if (res.status === 401 || res.status === 403) {
    throw new Error('PRIVATE_LEAGUE');
  }
  if (res.status === 404) {
    throw new Error('LEAGUE_NOT_FOUND');
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP_${res.status}`);
  }
  try {
    return JSON.parse(res.body);
  } catch {
    throw new Error('PRIVATE_LEAGUE');
  }
}

/** Removes cached league data, which may come from a private league. */
export function clearLeagueCache(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    for (const key of Object.keys(localStorage)) {
      if (
        key.startsWith(`${CACHE_PREFIX}league_`) ||
        key.startsWith('gridironedge_cache_v2_espn_ffl_')
      ) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore restricted storage
  }
}

export function parseLeagueUrlOrId(input: string): { leagueId: number | null; seasonId?: number } {
  const trimmed = input.trim();
  if (/^\d+$/.test(trimmed)) {
    return { leagueId: Number(trimmed) };
  }
  const leagueMatch = trimmed.match(/leagueId=(\d+)/i);
  const seasonMatch = trimmed.match(/seasonId=(\d{4})/i);
  return {
    leagueId: leagueMatch ? Number(leagueMatch[1]) : null,
    seasonId: seasonMatch ? Number(seasonMatch[1]) : undefined,
  };
}

export function getEmbeddedSnapshotBundle(): RawEspnBundle {
  return embeddedSnapshot as unknown as RawEspnBundle;
}

export interface LoadLeagueOptions {
  leagueId?: number;
  seasonId?: number;
  forceRefresh?: boolean;
  demoMode?: 'none' | '9cat';
}

export interface LoadLeagueResult {
  data: NormalizedLeagueData;
  rawBundle: RawEspnBundle;
  warning?: string;
}

export async function loadLeagueData(options: LoadLeagueOptions = {}): Promise<LoadLeagueResult> {
  const leagueId = options.leagueId ?? DEFAULT_LEAGUE_ID;
  const seasonId = options.seasonId ?? DEFAULT_SEASON_ID;
  const forceRefresh = Boolean(options.forceRefresh);
  const demoMode = options.demoMode ?? 'none';

  const leagueCacheKey = `league_${seasonId}_${leagueId}`;
  const schedCacheKey = `prosched_${seasonId}`;
  const sbCacheKey = `scoreboard`;

  if (forceRefresh) {
    const remaining = getRefreshCooldownRemainingMs();
    if (remaining > 0) {
      const cached = readCache<RawEspnBundle>(leagueCacheKey, 60 * 60 * 1000);
      if (cached) {
        const norm = normalizeEspnBundle(cached, 'cache');
        return {
          data: demoMode === '9cat' ? convertToNineCatDemo(norm) : norm,
          rawBundle: cached,
          warning: `Refresh cooldown active (${Math.ceil(remaining / 1000)}s remaining) to protect ESPN API limits.`,
        };
      }
    }
    lastForceRefreshAt = Date.now();
  }

  // 1. Try cache first (0 API calls!)
  if (!forceRefresh) {
    const cachedBundle = readCache<RawEspnBundle>(leagueCacheKey, LEAGUE_TTL_MS);
    if (cachedBundle) {
      const norm = normalizeEspnBundle(cachedBundle, 'cache');
      return {
        data: demoMode === '9cat' ? convertToNineCatDemo(norm) : norm,
        rawBundle: cachedBundle,
      };
    }
  }

  // 2. Fetch live from ESPN (at most 4 GET requests total: 1 league, 1 FA, 1 schedule if uncached, 1 scoreboard if uncached)
  try {
    const leagueUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mMatchupScore&view=mStatus&view=mTransactions2`;
    const faUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=kona_player_info`;
    const schedUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}?view=kona_game_state&view=proTeamSchedules_wl`;
    const sbUrl = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard`;

    const faFilter = JSON.stringify({
      players: {
        filterStatus: { value: ['FREEAGENT', 'WAIVERS'] },
        limit: 100,
        offset: 0,
        sortPercOwned: { sortAsc: false, sortPriority: 1 },
      },
    });

    const cachedSched = readCache<any>(schedCacheKey, SCHEDULE_TTL_MS);
    const cachedSb = forceRefresh ? null : readCache<any>(sbCacheKey, LEAGUE_TTL_MS);

    const [leagueRaw, faRaw, schedRaw, sbRaw] = await Promise.all([
      trackedFetchJson(leagueUrl),
      trackedFetchJson(faUrl, { headers: { 'X-Fantasy-Filter': faFilter } }),
      cachedSched ? Promise.resolve(cachedSched) : trackedFetchJson(schedUrl),
      cachedSb
        ? Promise.resolve(cachedSb)
        : trackedFetchJson(sbUrl).catch(() => ({ events: [] })),
    ]);

    if (!cachedSched) writeCache(schedCacheKey, schedRaw);
    if (!cachedSb) writeCache(sbCacheKey, sbRaw);

    const nextPeriod = Number(leagueRaw?.scoringPeriodId) + 1;
    const upcomingRosters = await trackedFetchJson(
      `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=mRoster&scoringPeriodId=${nextPeriod}`
    ).catch(() => undefined);

    const rawBundle: RawEspnBundle = {
      capturedAt: new Date().toISOString(),
      leagueId,
      seasonId,
      league: leagueRaw,
      freeAgents: faRaw,
      proSchedule: schedRaw,
      scoreboard: sbRaw,
      upcomingRosters,
    };

    writeCache(leagueCacheKey, rawBundle);
    const norm = normalizeEspnBundle(rawBundle, 'live');
    return {
      data: demoMode === '9cat' ? convertToNineCatDemo(norm) : norm,
      rawBundle,
    };
  } catch (err: any) {
    const code = String(err?.message ?? 'NETWORK_ERROR');
    if (code === 'PRIVATE_LEAGUE') {
      throw new Error(
        getHttpTransport().supportsEspnLogin
          ? `League ${leagueId} is private, or your ESPN session has expired. Open League and sign in with an ESPN account that belongs to it.`
          : `League ${leagueId} appears to be Private. Make it Public in ESPN League Settings to fetch live data without cookies.`
      );
    }
    if (code === 'LEAGUE_NOT_FOUND') {
      throw new Error(`ESPN League ${leagueId} (Season ${seasonId}) was not found.`);
    }

    // Graceful offline / corporate-firewall fallback for League 174724
    const fallback = getEmbeddedSnapshotBundle();
    const norm = normalizeEspnBundle(fallback, 'snapshot');
    return {
      data: demoMode === '9cat' ? convertToNineCatDemo(norm) : norm,
      rawBundle: fallback,
      warning: `Could not reach live ESPN (${code}). Showing embedded snapshot from ${new Date(fallback.capturedAt).toLocaleString()}.`,
    };
  }
}

/**
 * On-demand single GET request to search ALL ESPN Free Agents / Waivers by name.
 * Strictly user-triggered (never called automatically) to respect low API call rules.
 */
export async function searchEspnFreeAgentsByName(
  leagueId: number,
  seasonId: number,
  query: string
): Promise<NormalizedPlayer[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const faUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=kona_player_info`;
  const faFilter = JSON.stringify({
    players: {
      filterStatus: { value: ['FREEAGENT', 'WAIVERS'] },
      filterName: { value: clean },
      limit: 25,
      offset: 0,
      sortPercOwned: { sortAsc: false, sortPriority: 1 },
    },
  });
  const raw = await trackedFetchJson(faUrl, {
    headers: { 'X-Fantasy-Filter': faFilter },
  });
  return (raw?.players ?? [])
    .filter((entry: any) => entry?.player)
    .map((entry: any) =>
      normalizeSingleEspnPlayer(entry.player, seasonId, {
        lineupSlotId: -1,
        onTeamId: 0,
        status: String(entry.status ?? 'FREEAGENT'),
      })
    );
}
