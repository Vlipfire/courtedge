import { STANDARD_ESPN_POINTS_WEIGHTS } from '../constants';
import { getHttpTransport } from '../transport/httpTransport';
import type { NormalizedLeagueData, NormalizedPlayer } from '../types';
import { analyzeStreak, splitByTeammate, type GameLine, type StreakReport, type TeammateSplit } from './streak';

export interface NewsItem {
  id: string;
  playerId: number;
  /** note: a RotoWire player update. article: an ESPN story, shown as a summary with a link. */
  kind: 'note' | 'article';
  publishedAt: number;
  headline: string;
  body: string;
  url: string | null;
}

export interface MissingTeammate {
  id: number;
  name: string;
  status: string;
  minutesPerGame: number;
  split: TeammateSplit | null;
}

export interface PlayerInsight {
  streak: StreakReport | null;
  missingTeammates: MissingTeammate[];
}

const FANTASY = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons';
const NEWS = 'https://site.api.espn.com/apis/fantasy/v2/games';
const OUT = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION']);
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<any> }>();

/** Shares repeat lookups for ten minutes; failures aren't kept. */
export function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export async function getJson(url: string, filter?: unknown): Promise<any> {
  const res = await getHttpTransport().request({
    url,
    headers: filter ? { 'X-Fantasy-Filter': JSON.stringify(filter) } : undefined,
  });
  if (res.status !== 200) throw new Error(`HTTP_${res.status}`);
  return JSON.parse(res.body);
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

/** ESPN leaves HTML entities in some headlines. */
function plain(text: string): string {
  return text.replace(/&(?:#(\d{1,6})|(\w+));/g, (all, code, name) =>
    code ? String.fromCodePoint(Math.min(Number(code), 0x10ffff)) : (ENTITIES[name] ?? all)
  );
}

export function parseNews(raw: any): NewsItem[] {
  const seen = new Set<string>();
  return (raw?.feed ?? [])
    .filter((a: any) => a.type === 'Rotowire' || a.type === 'Story')
    .map((a: any): NewsItem => {
      const note = a.type === 'Rotowire';
      const link = a.links?.web?.href ?? a.links?.mobile?.href ?? '';
      return {
        id: `${a.id}`,
        playerId: Number(a.playerId ?? 0),
        kind: note ? 'note' : 'article',
        publishedAt: Date.parse(a.published ?? '') || 0,
        headline: plain(String(a.headline ?? '')),
        // Full articles stay on ESPN; only player notes are short enough to show whole.
        body: plain(String((note ? a.story : a.description) ?? '')),
        url: !note && /^https:\/\/([\w-]+\.)*espn\.com\//.test(link) ? link : null,
      };
    })
    .filter((n: NewsItem) => n.headline && !seen.has(n.id) && seen.add(n.id))
    .sort((a: NewsItem, b: NewsItem) => b.publishedAt - a.publishedAt);
}

export function fetchNews(playerIds: number[], limit = 40, game: 'fba' | 'ffl' = 'fba'): Promise<NewsItem[]> {
  if (playerIds.length === 0) return Promise.resolve([]);
  const query = [...playerIds].sort((a, b) => a - b).map((id) => `playerId=${id}`).join('&');
  return cached(`news:${game}:${query}:${limit}`, async () =>
    parseNews(await getJson(`${NEWS}/${game}/news/players?limit=${limit}&${query}`))
  );
}

export function parseGames(rawPlayer: any, seasonId: number): GameLine[] {
  return (rawPlayer?.stats ?? [])
    .filter((s: any) => s.statSplitTypeId === 5 && s.statSourceId === 0 && s.seasonId === seasonId)
    .map((s: any) => ({ scoringPeriodId: Number(s.scoringPeriodId), stats: s.stats ?? {} }));
}

/** Two requests: the player's NBA team (for who is out), then game logs for the player and those teammates. */
export function fetchPlayerInsight(
  data: NormalizedLeagueData,
  player: NormalizedPlayer
): Promise<PlayerInsight> {
  const { seasonId, leagueId, settings } = data;
  const weights = settings.isPointsLeague ? settings.scoringWeights : STANDARD_ESPN_POINTS_WEIGHTS;
  const base = `${FANTASY}/${seasonId}/segments/0/leagues/${leagueId}`;
  return cached(`insight:${leagueId}:${player.id}`, async () => {
    const team = player.proTeamId
      ? await getJson(`${base}?view=kona_player_info`, {
          players: {
            filterProTeamIds: { value: [player.proTeamId] },
            limit: 30,
            sortPercOwned: { sortAsc: false, sortPriority: 1 },
          },
        })
      : { players: [] };
    const missing: MissingTeammate[] = (team.players ?? [])
      .map((e: any) => e.player)
      .filter((p: any) => p?.id !== player.id && OUT.has(p?.injuryStatus))
      .map((p: any) => ({
        id: Number(p.id),
        name: String(p.fullName),
        status: String(p.injuryStatus),
        minutesPerGame: Number(
          p.stats?.find((s: any) => s.id === `00${seasonId}`)?.averageStats?.['40'] ?? 0
        ),
        split: null,
      }))
      .filter((p: MissingTeammate) => p.minutesPerGame >= 12)
      .sort((a: MissingTeammate, b: MissingTeammate) => b.minutesPerGame - a.minutesPerGame)
      .slice(0, 4);

    const cards = await getJson(`${base}?view=kona_playercard`, {
      players: {
        filterIds: { value: [player.id, ...missing.map((m) => m.id)] },
        filterStatsForTopScoringPeriodIds: { value: 200, additionalValue: [`00${seasonId}`] },
      },
    });
    const gamesOf = (id: number) =>
      parseGames((cards.players ?? []).find((e: any) => Number(e.id) === id)?.player, seasonId);
    const mine = gamesOf(player.id);
    return {
      streak: analyzeStreak(mine, weights),
      missingTeammates: missing.map((m) => ({ ...m, split: splitByTeammate(mine, gamesOf(m.id), weights) })),
    };
  });
}
