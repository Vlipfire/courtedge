import { BENCH_SLOT_ID, IR_SLOT_ID, STATS_MAP } from '../constants';
import { normalizeScoreboard } from '../normalizer';
import { getHttpTransport } from '../transport/httpTransport';
import type { NBALiveGame, NormalizedLeagueData, NormalizedPlayer } from '../types';

export interface LiveGame extends NBALiveGame {
  /** Regulation (or overtime) minutes left: 48 before tip-off, 0 when final. */
  minutesLeft: number;
}

export interface LivePlayer {
  id: number;
  name: string;
  slotId: number;
  isStarter: boolean;
  proTeamId: number;
  injuryStatus: string;
  points: number;
  /** ESPN stat ID -> value for today's game. Empty until the player has stats. */
  stats: Record<string, number>;
  game: LiveGame | null;
  /** Points so far plus the player's usual rate over the time left. */
  projected: number;
}

export interface LiveSide {
  teamId: number;
  weekTotal: number;
  todayTotal: number;
  projectedToday: number;
  players: LivePlayer[];
  startersLive: number;
  startersToPlay: number;
}

export interface LiveCategory {
  statId: string;
  label: string;
  mine: number;
  theirs: number;
  leader: 'mine' | 'theirs' | 'tied';
}

export interface LiveMatchup {
  scoringPeriodId: number;
  fetchedAt: number;
  me: LiveSide;
  opponent: LiveSide | null;
  categories: LiveCategory[];
  games: LiveGame[];
}

const REGULATION_MINUTES = 48;

export function parseLiveGames(rawScoreboard: any): LiveGame[] {
  const events: any[] = rawScoreboard?.events ?? [];
  return normalizeScoreboard(rawScoreboard).map((g, i) => {
    const status = events[i]?.status ?? {};
    const clock = Number(status.clock ?? 0) / 60;
    const fullQuartersLeft = Math.max(0, 4 - Number(status.period ?? 0));
    const minutesLeft =
      g.statusState === 'pre'
        ? REGULATION_MINUTES
        : g.statusState === 'post'
          ? 0
          : fullQuartersLeft * 12 + clock;
    return { ...g, minutesLeft };
  });
}

export function parseLiveMatchup(
  rawLeague: any,
  rawScoreboard: any,
  teamId: number,
  league: Pick<NormalizedLeagueData, 'settings' | 'proSchedule'>,
  playersById: Map<number, NormalizedPlayer>,
  fetchedAt: number
): LiveMatchup {
  const sp = Number(rawLeague.status?.latestScoringPeriod ?? rawLeague.scoringPeriodId);
  const period = Number(rawLeague.status?.currentMatchupPeriod);
  const matchup = (rawLeague.schedule ?? []).find(
    (m: any) =>
      m.matchupPeriodId === period && (m.home?.teamId === teamId || m.away?.teamId === teamId)
  );
  if (!matchup) throw new Error('No matchup found for this week.');
  const games = parseLiveGames(rawScoreboard);
  const isHome = matchup.home?.teamId === teamId;
  const rawMe = isHome ? matchup.home : matchup.away;
  const rawOpp = isHome ? matchup.away : matchup.home;

  const side = (raw: any): LiveSide => {
    const players: LivePlayer[] = (raw.rosterForCurrentScoringPeriod?.entries ?? []).map((e: any) => {
      const p = e.playerPoolEntry?.player ?? {};
      const id = Number(e.playerId);
      const proTeamId = Number(p.proTeamId ?? 0);
      const today = (p.stats ?? []).find(
        (s: any) => s.scoringPeriodId === sp && s.statSourceId === 0 && s.statSplitTypeId === 5
      );
      const gameId = league.proSchedule[proTeamId]?.[sp]?.[0]?.id;
      const game = games.find((g) => g.id === String(gameId)) ?? null;
      const points = Number(today?.appliedTotal ?? 0);
      const usual = playersById.get(id);
      const share = game ? Math.min(1, game.minutesLeft / REGULATION_MINUTES) : 0;
      return {
        id,
        name: String(p.fullName ?? id),
        slotId: Number(e.lineupSlotId),
        isStarter: e.lineupSlotId !== BENCH_SLOT_ID && e.lineupSlotId !== IR_SLOT_ID,
        proTeamId,
        injuryStatus: String(p.injuryStatus ?? 'ACTIVE'),
        points,
        stats: today?.stats ?? {},
        game,
        projected: points + share * (usual ? usual.blendedFPG * usual.playProbability : 0),
      };
    });
    const starters = players.filter((p) => p.isStarter);
    const byDay = raw.pointsByScoringPeriod ?? {};
    return {
      teamId: Number(raw.teamId),
      weekTotal: Number(raw.totalPointsLive ?? raw.totalPoints ?? 0),
      todayTotal: Number(
        raw.rosterForCurrentScoringPeriod?.appliedStatTotal ?? byDay[sp] ?? 0
      ),
      projectedToday: starters.reduce((sum, p) => sum + p.projected, 0),
      players: players.sort((a, b) => a.slotId - b.slotId),
      startersLive: starters.filter((p) => p.game?.statusState === 'in').length,
      startersToPlay: starters.filter((p) => p.game?.statusState === 'pre').length,
    };
  };

  const catScores = (raw: any) =>
    raw?.cumulativeScoreLive?.scoreByStat ?? raw?.cumulativeScore?.scoreByStat ?? {};
  const mineByStat = catScores(rawMe);
  const theirsByStat = catScores(rawOpp);
  const categories: LiveCategory[] = league.settings.isPointsLeague
    ? []
    : league.settings.scoringCategories.map((c) => {
        const mine = Number(mineByStat[c.statId]?.score ?? 0);
        const theirs = Number(theirsByStat[c.statId]?.score ?? 0);
        const ahead = c.isReverseItem ? mine < theirs : mine > theirs;
        return {
          statId: c.statId,
          label: STATS_MAP[c.statId] ?? c.abbrev,
          mine,
          theirs,
          leader: mine === theirs ? 'tied' : ahead ? 'mine' : 'theirs',
        };
      });

  return {
    scoringPeriodId: sp,
    fetchedAt,
    me: side(rawMe),
    opponent: rawOpp?.teamId != null ? side(rawOpp) : null,
    categories,
    games,
  };
}

async function getJson(url: string): Promise<any> {
  const res = await getHttpTransport().request({ url });
  if (res.status !== 200) throw new Error(`HTTP_${res.status}`);
  return JSON.parse(res.body);
}

/** Two small requests: this week's matchup with live player stats, and the NBA scoreboard. */
export async function fetchLiveMatchup(
  data: NormalizedLeagueData,
  teamId: number,
  playersById: Map<number, NormalizedPlayer>
): Promise<LiveMatchup> {
  const [league, scoreboard] = await Promise.all([
    getJson(
      `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${data.seasonId}/segments/0/leagues/${data.leagueId}?view=mMatchupScore&view=mLiveScoring&view=mStatus`
    ),
    getJson('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard'),
  ]);
  return parseLiveMatchup(league, scoreboard, teamId, data, playersById, Date.now());
}

/**
 * Players on the floor, from a game's box score. ESPN doesn't document its "active" flag, so it's
 * only trusted when it marks exactly five players on each team.
 */
export function parseOnCourt(rawSummary: any): number[] {
  const teams: any[] = rawSummary?.boxscore?.players ?? [];
  const perTeam = teams.map((t) =>
    (t.statistics?.[0]?.athletes ?? [])
      .filter((a: any) => a.active === true)
      .map((a: any) => Number(a.athlete?.id))
  );
  return perTeam.length === 2 && perTeam.every((ids) => ids.length === 5) ? perTeam.flat() : [];
}

/** One request per game, so callers should pass only games in progress with rostered players. */
export async function fetchOnCourt(gameIds: string[]): Promise<Set<number>> {
  const lists = await Promise.all(
    gameIds.map((id) =>
      getJson(
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(id)}`
      ).then(parseOnCourt, () => [])
    )
  );
  return new Set(lists.flat());
}
