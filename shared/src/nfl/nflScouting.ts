import { cached, fetchNews, getJson, type NewsItem } from '../insights/playerNews';
import idMapRaw from './data/nflIdMap.json';
import { ESPN_NFL_PRO_TEAM_MAP, NFL_INJURY_PLAY_PROB } from './nflConstants';
import {
  ESPN_DEFAULT_SCORING, analyzeNflForm, parseNflGames, rankMatchups, scoringRange, summarizeUsage,
  type NflFormReport, type NflGame, type NflScoringRange, type NflUsage,
} from './nflForm';
import type { NflNormalizedLeagueData, NflNormalizedPlayer } from './nflTypes';

const SLEEPER = 'https://api.sleeper.app';
const ESPN_TO = new Map<number, string>();
const SLEEPER_TO = idMapRaw as Record<string, number>;
for (const [sleeperId, espnId] of Object.entries(SLEEPER_TO)) ESPN_TO.set(espnId, sleeperId);
const TEAMS = [...new Set(Object.values(ESPN_NFL_PRO_TEAM_MAP))].filter((t) => t !== 'FA');
const LAST_WEEK = 18;

export interface NflNextGame {
  week: number;
  /** null on a bye. */
  opponent: string | null;
  isAway: boolean;
  /** 1 = gives up the most points to this position. null when unknown. */
  matchupRank: number | null;
}

export interface NflPlayerForm {
  games: NflGame[];
  form: NflFormReport | null;
  usage: NflUsage | null;
  range: NflScoringRange | null;
}

export interface NflPlayerStatus {
  injuryStatus: string;
  /** ESPN's short preview for this week. */
  weekOutlook: string;
}

export function espnIdOf(player: NflNormalizedPlayer, data: NflNormalizedLeagueData): number | null {
  if (player.position === 'DEF') return null;
  if (player.id.startsWith('espn-')) return Number(player.id.slice(5)) || null;
  return Number(data.fantasyCalc?.bySleeperId?.[player.id]?.espnId) || SLEEPER_TO[player.id] || null;
}

export function sleeperIdOf(player: NflNormalizedPlayer, data: NflNormalizedLeagueData): string | null {
  if (player.position === 'DEF') return player.team === 'FA' ? null : player.team;
  if (!player.id.startsWith('espn-')) return player.id;
  const espnId = player.id.slice(5);
  return data.fantasyCalc?.byEspnId?.[espnId]?.sleeperId ?? ESPN_TO.get(Number(espnId)) ?? null;
}

export function scoringOf(data: NflNormalizedLeagueData): Record<string, number> {
  return data.platform === 'espn' ? { ...ESPN_DEFAULT_SCORING, ...data.scoringSettings } : data.scoringSettings;
}

const weekly = (id: string, season: string) =>
  cached(`nfl-weeks:${season}:${id}`, () =>
    getJson(`${SLEEPER}/stats/nfl/player/${encodeURIComponent(id)}?season_type=regular&season=${season}&grouping=week`)
  );

export async function fetchNflForm(
  data: NflNormalizedLeagueData,
  player: NflNormalizedPlayer
): Promise<NflPlayerForm | null> {
  const id = sleeperIdOf(player, data);
  if (!id) return null;
  const [weeks, team] = await Promise.all([
    weekly(id, data.season),
    player.team !== 'FA' ? weekly(`TEAM_${player.team}`, data.season).catch(() => null) : null,
  ]);
  const scoring = scoringOf(data);
  const games = parseNflGames(weeks, team, scoring, player.position);
  return {
    games,
    form: analyzeNflForm(games, scoring, player.position),
    usage: summarizeUsage(games, player.position),
    range: scoringRange(games),
  };
}

/** This week and the next two. */
export async function fetchNextGames(
  data: NflNormalizedLeagueData,
  player: NflNormalizedPlayer
): Promise<NflNextGame[]> {
  if (player.team === 'FA') return [];
  const [schedule, season] = await Promise.all([
    cached(`nfl-schedule:${data.season}`, () => getJson(`${SLEEPER}/schedule/nfl/regular/${data.season}`)),
    cached(`nfl-defenses:${data.season}`, async () => {
      const all = await getJson(`${SLEEPER}/v1/stats/nfl/regular/${data.season}`);
      return Object.fromEntries(TEAMS.map((t) => [t, all[t]]));
    }).catch(() => null),
  ]);
  const ranks = rankMatchups(season, TEAMS, player.position);
  const out: NflNextGame[] = [];
  for (let week = data.currentWeek; week <= Math.min(LAST_WEEK, data.currentWeek + 2); week++) {
    const g = (schedule ?? []).find((x: any) => x.week === week && (x.home === player.team || x.away === player.team));
    const isAway = g?.away === player.team;
    const opponent = g ? String(isAway ? g.home : g.away) : null;
    out.push({ week, opponent, isAway, matchupRank: opponent ? (ranks.get(opponent) ?? null) : null });
  }
  return out;
}

/** Current injury status and weekly preview from ESPN, keyed by our player id. */
export async function fetchNflStatuses(
  data: NflNormalizedLeagueData,
  players: NflNormalizedPlayer[]
): Promise<Record<string, NflPlayerStatus>> {
  const byEspn = new Map(players.map((p) => [espnIdOf(p, data), p.id]));
  const ids = [...byEspn.keys()].filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (ids.length === 0) return {};
  return cached(`nfl-status:${data.season}:${data.currentWeek}:${ids.join(',')}:${players[0].id}`, async () => {
    const raw = await getJson(
      `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${data.season}/segments/0/leaguedefaults/3?view=kona_player_info`,
      {
        players: {
          filterIds: { value: ids },
          // ESPN rejects a limit without a sort. The stats filter only keeps the response small.
          limit: ids.length,
          sortPercOwned: { sortAsc: false, sortPriority: 1 },
          filterStatsForTopScoringPeriodIds: { value: 1, additionalValue: [`00${data.season}`] },
        },
      }
    );
    const out: Record<string, NflPlayerStatus> = {};
    for (const e of raw.players ?? []) {
      const id = byEspn.get(Number(e.id));
      if (!id) continue;
      out[id] = {
        injuryStatus: String(e.player?.injuryStatus ?? 'ACTIVE'),
        weekOutlook: String(e.player?.outlooks?.outlooksByWeek?.[data.currentWeek] ?? ''),
      };
    }
    return out;
  });
}

const ESPN_STATUS: Record<string, string> = { INJURY_RESERVE: 'IR', SUSPENSION: 'SUS' };

/** Replaces the status in the bundled Sleeper player list, which is only as new as the app build. */
export function withLiveStatus(player: NflNormalizedPlayer, live: NflPlayerStatus | undefined): NflNormalizedPlayer {
  if (!live) return player;
  const injuryStatus = ESPN_STATUS[live.injuryStatus] ?? live.injuryStatus;
  const playProbability = NFL_INJURY_PLAY_PROB[injuryStatus] ?? 1;
  return {
    ...player,
    injuryStatus,
    playProbability,
    weeklyProjPts: Number((player.healthyWeeklyProjPts * playProbability).toFixed(1)),
  };
}

/** News for several players, with playerId still ESPN's; use the returned map to get back to ours. */
export async function fetchNflNews(
  data: NflNormalizedLeagueData,
  players: NflNormalizedPlayer[],
  limit: number
): Promise<{ items: NewsItem[]; byEspnId: Map<number, NflNormalizedPlayer> }> {
  const byEspnId = new Map<number, NflNormalizedPlayer>();
  for (const p of players) {
    const id = espnIdOf(p, data);
    if (id) byEspnId.set(id, p);
  }
  return { items: await fetchNews([...byEspnId.keys()], limit, 'ffl'), byEspnId };
}

export type { NflFormReport, NflGame, NflScoringRange, NflUsage };
