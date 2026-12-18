import fs from 'node:fs';
import path from 'node:path';

const LEAGUE_ID = '1334763363342774272';
const FANTASY_POS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF']);

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function main() {
  console.log('Capturing Sleeper Dynasty League 1334763363342774272 + compact NFL directory...');
  const [league, rosters, users, tradedPicks, trendingAdd, scoreboardRaw, allPlayers] =
    await Promise.all([
      fetchJson(`https://api.sleeper.app/v1/league/${LEAGUE_ID}`),
      fetchJson(`https://api.sleeper.app/v1/league/${LEAGUE_ID}/rosters`),
      fetchJson(`https://api.sleeper.app/v1/league/${LEAGUE_ID}/users`),
      fetchJson(`https://api.sleeper.app/v1/league/${LEAGUE_ID}/traded_picks`),
      fetchJson(`https://api.sleeper.app/v1/players/nfl/trending/add?lookback_hours=24&limit=50`),
      fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard`),
      fetchJson(`https://api.sleeper.app/v1/players/nfl`),
    ]);

  const currentWeek = Number(league?.settings?.leg ?? 15);
  const matchups = await fetchJson(
    `https://api.sleeper.app/v1/league/${LEAGUE_ID}/matchups/${currentWeek}`
  );

  // Collect all rostered + taxi + reserve + trending player IDs so 100% of league players are included
  const mustKeepIds = new Set();
  for (const r of rosters) {
    for (const id of r.players ?? []) mustKeepIds.add(String(id));
    for (const id of r.taxi ?? []) mustKeepIds.add(String(id));
    for (const id of r.reserve ?? []) mustKeepIds.add(String(id));
  }
  for (const t of trendingAdd) mustKeepIds.add(String(t.player_id));

  const compactPlayers = {};
  for (const [id, p] of Object.entries(allPlayers)) {
    if (!p || !FANTASY_POS.has(p.position)) continue;
    const rank = typeof p.search_rank === 'number' ? p.search_rank : 9999;
    const keep =
      mustKeepIds.has(id) ||
      p.position === 'DEF' ||
      (p.active !== false && p.team && rank <= 550);
    if (!keep) continue;

    compactPlayers[id] = {
      n:
        p.position === 'DEF'
          ? `${p.first_name ?? ''} ${p.last_name ?? id}`.trim()
          : (p.full_name || `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || id),
      p: p.position,
      t: p.team ?? 'FA',
      a: typeof p.age === 'number' ? p.age : null,
      e: typeof p.years_exp === 'number' ? p.years_exp : 0,
      i: p.injury_status ?? null,
      d: typeof p.depth_chart_order === 'number' ? p.depth_chart_order : null,
      r: rank,
    };
  }

  const trimmedScoreboard = {
    events: (scoreboardRaw.events ?? []).map((ev) => ({
      id: ev.id,
      date: ev.date,
      shortName: ev.shortName ?? ev.name ?? '',
      status: {
        type: {
          state: ev.status?.type?.state ?? 'pre',
          shortDetail: ev.status?.type?.shortDetail ?? ev.status?.type?.description ?? '',
        },
      },
      competitions: (ev.competitions ?? []).slice(0, 1).map((c) => ({
        competitors: (c.competitors ?? []).map((comp) => ({
          homeAway: comp.homeAway,
          score: comp.score,
          team: {
            abbreviation: comp.team?.abbreviation ?? '',
          },
        })),
      })),
    })),
  };

  const outDir = path.resolve('shared/src/nfl/data');
  fs.mkdirSync(outDir, { recursive: true });

  const playersPath = path.join(outDir, 'nflPlayersCompact.json');
  fs.writeFileSync(playersPath, JSON.stringify(compactPlayers));
  const playersKb = (fs.statSync(playersPath).size / 1024).toFixed(1);

  const snapshot = {
    capturedAt: new Date().toISOString(),
    leagueId: LEAGUE_ID,
    currentWeek,
    league,
    rosters,
    users,
    matchups,
    tradedPicks,
    trendingAdd,
    scoreboard: trimmedScoreboard,
  };
  const snapPath = path.join(outDir, 'sleeper1334763363342774272Snapshot.json');
  fs.writeFileSync(snapPath, JSON.stringify(snapshot));
  const snapKb = (fs.statSync(snapPath).size / 1024).toFixed(1);

  console.log(
    `Saved nflPlayersCompact.json (${Object.keys(compactPlayers).length} players, ${playersKb} KB)`
  );
  console.log(
    `Saved sleeper1334763363342774272Snapshot.json (${rosters.length} teams, ${tradedPicks.length} traded picks, ${snapKb} KB)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
