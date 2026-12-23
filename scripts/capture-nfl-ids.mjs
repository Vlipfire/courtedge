// Matches Sleeper player IDs to ESPN's, which player news and injury status need.
// Run occasionally (new rookies each spring): node scripts/capture-nfl-ids.mjs
import fs from 'node:fs';

const POSITIONS = { QB: 1, RB: 2, WR: 3, TE: 4, K: 5 };
const SEASON = process.argv[2] ?? '2026';

async function json(url, headers) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}
const key = (name) =>
  name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ (jr|sr|ii|iii|iv|v)$/, '').replace(/ /g, '');

const [sleeper, espn] = await Promise.all([
  json('https://api.sleeper.app/v1/players/nfl'),
  json(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${SEASON}/players?view=players_wl`, {
    'X-Fantasy-Filter': JSON.stringify({ filterActive: { value: true } }),
  }),
]);

const byName = new Map();
for (const p of espn) {
  const k = `${key(p.fullName)}|${p.defaultPositionId}`;
  byName.set(k, byName.has(k) ? null : p.id); // null: two players share the name, so don't guess
}

const ids = {};
for (const [id, p] of Object.entries(sleeper)) {
  if (!POSITIONS[p.position] || !p.active) continue;
  const match = p.espn_id ?? byName.get(`${key(`${p.first_name} ${p.last_name}`)}|${POSITIONS[p.position]}`);
  if (match) ids[id] = Number(match);
}
fs.writeFileSync('shared/src/nfl/data/nflIdMap.json', JSON.stringify(ids));
console.log(`Matched ${Object.keys(ids).length} players.`);
