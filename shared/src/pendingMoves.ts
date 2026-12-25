import type { NormalizedLeagueData, NormalizedPlayer, NormalizedTeam } from './types';

/**
 * Moves made after games start only take effect the next scoring period. `roster` is who the
 * team has today; this is who it has on `scoringPeriodId`.
 */
export function rosterFor(
  team: NormalizedTeam,
  scoringPeriodId: number,
  currentScoringPeriodId: number
): NormalizedPlayer[] {
  const moves = team.pendingMoves;
  if (!moves || scoringPeriodId <= currentScoringPeriodId) return team.roster;
  const dropped = new Set(moves.dropped.map((p) => p.id));
  return [...team.roster.filter((p) => !dropped.has(p.id)), ...moves.added];
}

/** For forward-looking tools (waivers, trades, playoffs): every team as it will be. */
export function withPendingMoves(data: NormalizedLeagueData): NormalizedLeagueData {
  if (!data.teams.some((t) => t.pendingMoves)) return data;
  return {
    ...data,
    teams: data.teams.map((t) => ({ ...t, roster: rosterFor(t, Infinity, 0) })),
  };
}
