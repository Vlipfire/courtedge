import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LEAGUE_ID, DEFAULT_SEASON_ID } from '../../shared/src/constants';
import type { RawEspnBundle } from '../../shared/src/types';

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT ?? 3001);
const STATE_PATH = path.resolve('server/data/state.json');

interface ServerCacheItem {
  savedAt: number;
  data: any;
}

const memCache = new Map<string, ServerCacheItem>();
const LEAGUE_TTL_MS = 5 * 60 * 1000;
const SCHED_TTL_MS = 24 * 60 * 60 * 1000;

function getCached<T>(key: string, ttlMs: number): T | null {
  const hit = memCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.savedAt > ttlMs) {
    memCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached(key: string, data: any) {
  memCache.set(key, { savedAt: Date.now(), data });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    defaultLeagueId: DEFAULT_LEAGUE_ID,
    defaultSeasonId: DEFAULT_SEASON_ID,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/espn/bundle', async (req, res) => {
  const leagueId = Number(req.query.leagueId ?? DEFAULT_LEAGUE_ID);
  const seasonId = Number(req.query.seasonId ?? DEFAULT_SEASON_ID);
  const forceRefresh = req.query.refresh === '1';

  const cacheKey = `bundle_${seasonId}_${leagueId}`;
  if (!forceRefresh) {
    const cached = getCached<RawEspnBundle>(cacheKey, LEAGUE_TTL_MS);
    if (cached) {
      res.json({ cached: true, bundle: cached });
      return;
    }
  }

  try {
    const headers: Record<string, string> = {};
    const espnS2 = req.header('x-espn-s2');
    const swid = req.header('x-espn-swid');
    if (espnS2 && swid) {
      headers['Cookie'] = `espn_s2=${espnS2}; SWID=${swid}`;
    }

    const leagueUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mMatchupScore&view=mStatus`;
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

    const cachedSched = getCached<any>(`sched_${seasonId}`, SCHED_TTL_MS);

    const [lRes, faRes, scRes, sbRes] = await Promise.all([
      fetch(leagueUrl, { headers }),
      fetch(faUrl, { headers: { ...headers, 'X-Fantasy-Filter': faFilter } }),
      cachedSched ? Promise.resolve(null) : fetch(schedUrl),
      fetch(sbUrl),
    ]);

    if (!lRes.ok || !faRes.ok || (scRes && !scRes.ok) || !sbRes.ok) {
      res.status(502).json({
        error: `ESPN upstream error: league=${lRes.status} fa=${faRes.status}`,
      });
      return;
    }

    const [league, freeAgents, proSchedule, scoreboard] = await Promise.all([
      lRes.json(),
      faRes.json(),
      cachedSched ? Promise.resolve(cachedSched) : scRes!.json(),
      sbRes.json(),
    ]);

    if (!cachedSched) setCached(`sched_${seasonId}`, proSchedule);

    const bundle: RawEspnBundle = {
      capturedAt: new Date().toISOString(),
      leagueId,
      seasonId,
      league,
      freeAgents,
      proSchedule,
      scoreboard,
    };

    setCached(cacheKey, bundle);
    res.json({ cached: false, bundle });
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? 'Failed to fetch ESPN data' });
  }
});

app.get('/api/preferences', (_req, res) => {
  try {
    if (!fs.existsSync(STATE_PATH)) {
      res.json({});
      return;
    }
    res.json(JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')));
  } catch {
    res.json({});
  }
});

app.put('/api/preferences', (req, res) => {
  try {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify(req.body ?? {}, null, 2));
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? 'Failed to save preferences' });
  }
});

app.listen(PORT, () => {
  console.log(`CourtEdge API proxy listening on http://localhost:${PORT}`);
});
