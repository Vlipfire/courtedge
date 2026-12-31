import { BENCH_SLOT_ID, IR_SLOT_ID, STATS_MAP } from '../constants';
import { normalizeScoreboard } from '../normalizer';
import { getHttpTransport } from '../transport/httpTransport';
import type {
  LiveMatchupContext,
  NBALiveGame,
  NormalizedLeagueData,
  NormalizedPlayer,
} from '../types';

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

/**
 * Computes the effective share (0..1) of a full game's production still remaining,
 * accounting for game clock, late-scratch/DNP detection, and Q4 blowout garbage time.
 */
export function computeLiveRemainingShare(
  game: Pick<NBALiveGame, 'statusState' | 'minutesLeft' | 'scoreDiff'> | null | undefined,
  opts?: { hasAnyStats?: boolean; minutesPlayed?: number }
): number {
  if (!game || game.statusState === 'post') return 0;
  if (game.statusState === 'pre') return 1;
  const minsLeft = Math.max(0, game.minutesLeft ?? REGULATION_MINUTES / 2);
  let share = Math.min(1, minsLeft / REGULATION_MINUTES);

  // Late scratch / DNP-CD detection: if past halftime with zero stats and zero minutes played, don't project phantom points
  if (
    opts &&
    minsLeft <= 24 &&
    opts.hasAnyStats === false &&
    (opts.minutesPlayed ?? 0) <= 0
  ) {
    return 0;
  }

  // Q4 blowout garbage-time discount: starters typically sit in 20+ pt Q4 blowouts
  const diff = game.scoreDiff ?? 0;
  if (minsLeft <= 12 && diff >= 20) {
    share *= 0.4;
  } else if (minsLeft <= 8 && diff >= 15) {
    share *= 0.55;
  }

  return Number(Math.max(0, Math.min(1, share)).toFixed(4));
}

export function parseLiveGames(rawScoreboard: any): LiveGame[] {
  return normalizeScoreboard(rawScoreboard, REGULATION_MINUTES, 12).map((g) => ({
    ...g,
    minutesLeft: g.minutesLeft ?? (g.statusState === 'pre' ? REGULATION_MINUTES : 0),
  }));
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
      const statsObj: Record<string, number> = today?.stats ?? {};
      const minutesPlayed = Number(statsObj['40'] ?? 0);
      const hasAnyStats = Object.keys(statsObj).length > 0 || points !== 0;
      const usual = playersById.get(id);
      const share = computeLiveRemainingShare(game, { hasAnyStats, minutesPlayed });
      return {
        id,
        name: String(p.fullName ?? id),
        slotId: Number(e.lineupSlotId),
        isStarter: e.lineupSlotId !== BENCH_SLOT_ID && e.lineupSlotId !== IR_SLOT_ID,
        proTeamId,
        injuryStatus: String(p.injuryStatus ?? 'ACTIVE'),
        points,
        stats: statsObj,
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

/** Converts a live poll snapshot into the compact LiveMatchupContext consumed by simulateMatchup(). */
export function toLiveMatchupContext(live: LiveMatchup): LiveMatchupContext {
  const mapPlayers = (players: LivePlayer[]) =>
    players.map((p) => ({
      id: p.id,
      isStarter: p.isStarter,
      points: p.points,
      minutesPlayed: Number(p.stats['40'] ?? 0),
      hasAnyStats: Object.keys(p.stats).length > 0 || p.points !== 0,
      gameState: p.game?.statusState ?? null,
      minutesLeft: p.game?.minutesLeft ?? 0,
      scoreDiff: p.game?.scoreDiff ?? 0,
    }));

  return {
    scoringPeriodId: live.scoringPeriodId,
    myWeekTotal: live.me.weekTotal,
    oppWeekTotal: live.opponent?.weekTotal ?? 0,
    myPlayers: mapPlayers(live.me.players),
    oppPlayers: mapPlayers(live.opponent?.players ?? []),
    games: live.games,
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
