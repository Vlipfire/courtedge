import { getHttpTransport } from '../transport/httpTransport';
import type { NormalizedLeagueData } from '../types';
import { diffLineup, type DayRoster, type LineupMove } from './lineupPlan';

export const READS = 'https://lm-api-reads.fantasy.espn.com';
const WRITES = 'https://lm-api-writes.fantasy.espn.com';

export const leaguePath = (seasonId: number, leagueId: number) =>
  `/apis/v3/games/fba/seasons/${seasonId}/segments/0/leagues/${leagueId}`;

export async function fetchDayRoster(
  leagueId: number,
  seasonId: number,
  teamId: number,
  scoringPeriodId: number
): Promise<DayRoster> {
  const res = await getHttpTransport().request({
    url: `${READS}${leaguePath(seasonId, leagueId)}?view=mRoster&view=mStatus&scoringPeriodId=${scoringPeriodId}`,
  });
  if (res.status !== 200) throw new Error(`ESPN returned ${res.status} for the roster.`);
  const raw = JSON.parse(res.body);
  const team = (raw.teams ?? []).find((t: any) => t.id === teamId);
  const current = Number(raw.status?.latestScoringPeriod);
  // Refuse to guess: a wrong day or missing roster could produce a wrong write.
  if (!team?.roster?.entries || !current || raw.scoringPeriodId !== scoringPeriodId) {
    throw new Error('ESPN sent an unexpected roster response.');
  }
  return {
    leagueId,
    seasonId,
    teamId,
    scoringPeriodId,
    currentScoringPeriodId: current,
    players: team.roster.entries.map((e: any) => ({
      playerId: Number(e.playerId),
      name: String(e.playerPoolEntry?.player?.fullName ?? e.playerId),
      slotId: Number(e.lineupSlotId),
      eligibleSlots: (e.playerPoolEntry?.player?.eligibleSlots ?? []).map(Number),
      proTeamId: Number(e.playerPoolEntry?.player?.proTeamId ?? 0),
      injuryStatus: String(e.playerPoolEntry?.player?.injuryStatus ?? 'ACTIVE'),
      espnLocked: Boolean(e.playerPoolEntry?.lineupLocked),
    })),
  };
}

export type LineupWriteType = 'ROSTER' | 'FUTURE_ROSTER';

export const writeTypeFor = (day: DayRoster): LineupWriteType =>
  day.scoringPeriodId > day.currentScoringPeriodId ? 'FUTURE_ROSTER' : 'ROSTER';

export function buildLineupPayload(day: DayRoster, moves: LineupMove[], memberId: string) {
  return {
    isLeagueManager: false,
    teamId: day.teamId,
    type: writeTypeFor(day),
    memberId,
    scoringPeriodId: day.scoringPeriodId,
    executionType: 'EXECUTE',
    items: moves.map((m) => ({
      playerId: m.playerId,
      type: 'LINEUP',
      fromLineupSlotId: m.fromSlotId,
      toLineupSlotId: m.toSlotId,
    })),
  };
}

export interface LineupWriteResult {
  scoringPeriodId: number;
  writeType: LineupWriteType | null;
  /**
   * dry-run: checked, nothing sent. verified: ESPN's roster now matches. rejected: ESPN refused it.
   * blocked: our own checks stopped it. unknown: sent, but the outcome couldn't be confirmed.
   */
  outcome: 'dry-run' | 'verified' | 'rejected' | 'blocked' | 'unknown';
  message: string;
  diagnostics: { request?: unknown; status?: number; response?: string };
}

/** Member IDs identify people, so keep them out of anything shown or copied. */
export const redact = (text: string) => text.replace(/\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}/gi, '{member}');

/** Sends a transaction once. A missing status means no reply, so the change may or may not have gone through. */
export async function postTransaction(
  seasonId: number,
  leagueId: number,
  payload: unknown
): Promise<{ status?: number; response: string }> {
  try {
    const res = await getHttpTransport().request({
      url: `${WRITES}${leaguePath(seasonId, leagueId)}/transactions/`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Fantasy-Source': 'kona',
        'X-Fantasy-Platform': 'kona-PROD',
      },
      body: JSON.stringify(payload),
    });
    return { status: res.status, response: redact(res.body).slice(0, 4000) };
  } catch {
    return { response: 'No response' };
  }
}

/**
 * Sends one day's confirmed moves. Re-reads ESPN first so a lineup or lock that changed since the
 * preview stops the write, never retries, and re-reads afterwards to confirm the result.
 */
export async function applyLineupMoves(
  preview: DayRoster,
  moves: LineupMove[],
  memberId: string,
  league: Pick<NormalizedLeagueData, 'settings' | 'proSchedule' | 'scoreboard'>,
  options: { dryRun: boolean; now?: () => number }
): Promise<LineupWriteResult> {
  const { leagueId, seasonId, teamId, scoringPeriodId } = preview;
  const now = options.now ?? Date.now;
  const read = () => fetchDayRoster(leagueId, seasonId, teamId, scoringPeriodId);
  let writeType: LineupWriteType | null = null;
  const result = (
    outcome: LineupWriteResult['outcome'],
    message: string,
    diagnostics: LineupWriteResult['diagnostics'] = {}
  ): LineupWriteResult => ({ scoringPeriodId, writeType, outcome, message, diagnostics });

  if (moves.length === 0) return result('blocked', 'There is nothing to change.');

  let fresh: DayRoster;
  try {
    fresh = await read();
  } catch {
    return result('blocked', "Couldn't read your current lineup, so nothing was sent.");
  }
  writeType = writeTypeFor(fresh);

  const current = new Map(fresh.players.map((p) => [p.playerId, p.slotId]));
  if (moves.some((m) => current.get(m.playerId) !== m.fromSlotId)) {
    return result('blocked', 'Your ESPN lineup changed since this preview. Review it again.');
  }
  const target = Object.fromEntries(moves.map((m) => [m.playerId, m.toSlotId]));
  const { problems } = diffLineup(fresh, target, league, now());
  if (problems.length > 0) return result('blocked', problems.join(' '));

  const payload = buildLineupPayload(fresh, moves, memberId);
  const request = JSON.parse(redact(JSON.stringify(payload)));
  if (options.dryRun) {
    return result('dry-run', 'All checks passed. Nothing was sent to ESPN.', { request });
  }

  const { status, response } = await postTransaction(seasonId, leagueId, payload);
  const diagnostics = { request, status, response };

  // The roster itself is the only proof, whatever the response said.
  let applied: boolean | null = null;
  try {
    const after = new Map((await read()).players.map((p) => [p.playerId, p.slotId]));
    applied = moves.every((m) => after.get(m.playerId) === m.toSlotId);
  } catch {
    applied = null;
  }

  if (applied) return result('verified', 'Saved. ESPN shows the new lineup.', diagnostics);
  if (status !== undefined && (status < 200 || status >= 300) && applied === false) {
    return result('rejected', `ESPN refused the change (${status}). ${espnMessage(response)}`.trim(), diagnostics);
  }
  return result(
    'unknown',
    "Couldn't confirm the change. Check your lineup in the ESPN app before trying again.",
    diagnostics
  );
}

export function espnMessage(body: string): string {
  try {
    const parsed = JSON.parse(body);
    return String(parsed.details?.[0]?.message ?? parsed.messages?.[0] ?? '');
  } catch {
    return '';
  }
}
