import type {
  NBALiveGame,
  NormalizedLeagueData,
  NormalizedPlayer,
  ProGame,
} from '../types';

const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'numeric',
  day: 'numeric',
});

export function getScoringPeriodShortDate(
  sp: number,
  proSchedule: NormalizedLeagueData['proSchedule']
): string {
  let minDate = Infinity;
  for (const teamSched of Object.values(proSchedule)) {
    const games = teamSched?.[sp];
    if (!games) continue;
    for (const g of games) {
      if (g.date > 0 && g.date < minDate) {
        minDate = g.date;
      }
    }
  }
  if (!Number.isFinite(minDate)) return `Day ${sp}`;
  return SHORT_DATE_FMT.format(new Date(minDate));
}

export function formatScoringPeriodDate(
  sp: number,
  proSchedule: NormalizedLeagueData['proSchedule'],
  currentSp: number
): string {
  const short = getScoringPeriodShortDate(sp, proSchedule);
  return sp === currentSp ? `Today · ${short}` : short;
}

export function getGameStatusFromScoreboard(
  gameId: number,
  scoreboard: NBALiveGame[]
): 'pre' | 'in' | 'post' | null {
  const idStr = String(gameId);
  const found = scoreboard.find((ev) => ev.id === idStr);
  return found ? found.statusState : null;
}

export function isGameUnplayed(
  game: ProGame,
  nowMs: number,
  scoreboard: NBALiveGame[]
): boolean {
  if (game.statsOfficial) return false;
  const sbStatus = getGameStatusFromScoreboard(game.id, scoreboard);
  if (sbStatus === 'in' || sbStatus === 'post') return false;
  if (game.date > 0 && game.date <= nowMs) return false;
  return true;
}

export function countUnplayedNbaGamesOnDay(
  sp: number,
  proSchedule: NormalizedLeagueData['proSchedule'],
  nowMs: number,
  scoreboard: NBALiveGame[]
): number {
  const seen = new Set<number>();
  for (const teamSched of Object.values(proSchedule)) {
    const games = teamSched?.[sp];
    if (!games) continue;
    for (const g of games) {
      if (isGameUnplayed(g, nowMs, scoreboard)) {
        seen.add(g.id);
      }
    }
  }
  return seen.size;
}

export function playerHasUnplayedGameOnDay(
  player: NormalizedPlayer,
  scoringPeriodId: number,
  proSchedule: NormalizedLeagueData['proSchedule'],
  nowMs: number,
  scoreboard: NBALiveGame[]
): boolean {
  const games = proSchedule[player.proTeamId]?.[scoringPeriodId];
  if (!Array.isArray(games) || games.length === 0) return false;
  return games.some((g) => isGameUnplayed(g, nowMs, scoreboard));
}

export function isGameAddableForStreaming(
  player: NormalizedPlayer,
  scoringPeriodId: number,
  currentScoringPeriodId: number,
  proSchedule: NormalizedLeagueData['proSchedule'],
  nowMs: number,
  scoreboard: NBALiveGame[]
): boolean {
  // Players on WAIVERS cannot clear in time to start today
  if (player.status === 'WAIVERS' && scoringPeriodId <= currentScoringPeriodId) {
    return false;
  }
  return playerHasUnplayedGameOnDay(
    player,
    scoringPeriodId,
    proSchedule,
    nowMs,
    scoreboard
  );
}
