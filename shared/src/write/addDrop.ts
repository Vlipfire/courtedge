import { getHttpTransport } from '../transport/httpTransport';
import type { NormalizedLeagueData } from '../types';
import { READS, espnMessage, leaguePath, postTransaction, redact } from './espnWriteClient';

export interface AddDropPlayer {
  playerId: number;
  name: string;
}

export interface AddDropCheck {
  kind: 'FREEAGENT' | 'WAIVER';
  scoringPeriodId: number;
  rosterSize: number;
  rosterLimit: number;
  addsUsedThisWeek: number;
  /** -1 when the league has no limit. */
  addsAllowedThisWeek: number;
  problems: string[];
}

export interface AddDropResult {
  /** submitted: a waiver claim ESPN accepted but hasn't processed. Others match LineupWriteResult. */
  outcome: 'dry-run' | 'verified' | 'submitted' | 'rejected' | 'blocked' | 'unknown';
  message: string;
  diagnostics: { request?: unknown; status?: number; response?: string };
}

async function read(data: NormalizedLeagueData, query: string, filter?: unknown): Promise<any> {
  const res = await getHttpTransport().request({
    url: `${READS}${leaguePath(data.seasonId, data.leagueId)}?${query}`,
    headers: filter ? { 'X-Fantasy-Filter': JSON.stringify(filter) } : undefined,
  });
  if (res.status !== 200) throw new Error(`ESPN returned ${res.status}.`);
  return JSON.parse(res.body);
}

async function readTeam(data: NormalizedLeagueData, teamId: number) {
  const raw = await read(data, 'view=mRoster&view=mTeam&view=mStatus');
  const team = (raw.teams ?? []).find((t: any) => t.id === teamId);
  if (!team?.roster?.entries || !raw.status?.latestScoringPeriod) {
    throw new Error('ESPN sent an unexpected roster response.');
  }
  return { raw, team, entries: team.roster.entries as any[] };
}

/** Reads ESPN fresh and lists every reason the add/drop shouldn't go ahead. */
export async function checkAddDrop(
  data: NormalizedLeagueData,
  teamId: number,
  add: AddDropPlayer,
  drop: AddDropPlayer | null
): Promise<AddDropCheck> {
  const ids = [add.playerId, ...(drop ? [drop.playerId] : [])];
  const [{ raw, team, entries }, pool] = await Promise.all([
    readTeam(data, teamId),
    read(data, 'view=kona_player_info', { players: { filterIds: { value: ids } } }),
  ]);
  const inPool = (id: number) => (pool.players ?? []).find((p: any) => Number(p.id) === id);
  const { settings } = data;
  const problems: string[] = [];

  const addEntry = inPool(add.playerId);
  const status = String(addEntry?.status ?? '');
  if (status !== 'FREEAGENT' && status !== 'WAIVERS') {
    problems.push(`${add.name} is no longer available.`);
  }

  if (drop) {
    const entry = entries.find((e) => Number(e.playerId) === drop.playerId);
    if (!entry) problems.push(`${drop.name} is no longer on your team.`);
    else if (entry.playerPoolEntry?.lineupLocked || entry.playerPoolEntry?.rosterLocked) {
      problems.push(
        `ESPN has locked ${drop.name}'s roster spot for today. Try again once the next day opens.`
      );
    }
    if (inPool(drop.playerId)?.player?.droppable === false) {
      problems.push(`${drop.name} is on ESPN's can't-drop list.`);
    }
  }

  const onIr = entries.filter((e) => Number(e.lineupSlotId) === 13).length;
  const rosterLimit = settings.activeSlots.length + settings.benchSlotCount;
  const rosterSize = entries.length - onIr;
  if (rosterSize + 1 - (drop ? 1 : 0) > rosterLimit) {
    problems.push('Your roster is full, so you need to drop someone.');
  }

  const period = Number(raw.status.currentMatchupPeriod);
  const days = settings.matchupPeriods[period]?.length ?? 7;
  const used = Number(team.transactionCounter?.matchupAcquisitionTotals?.[String(period)] ?? 0);
  const allowed =
    settings.matchupAcquisitionLimit < 0
      ? -1
      : settings.matchupAcquisitionLimit * (settings.matchupLimitPerScoringPeriod ? days : 1);
  if (allowed >= 0 && used >= allowed) {
    problems.push(`You've used all ${allowed} adds this week.`);
  }
  const season = Number(team.transactionCounter?.acquisitions ?? 0);
  if (settings.seasonAcquisitionLimit >= 0 && season >= settings.seasonAcquisitionLimit) {
    problems.push(`You've used all ${settings.seasonAcquisitionLimit} adds this season.`);
  }
  if (status === 'WAIVERS' && settings.faab) {
    problems.push('This league uses waiver bidding, which CourtEdge does not support yet.');
  }

  return {
    kind: status === 'WAIVERS' ? 'WAIVER' : 'FREEAGENT',
    scoringPeriodId: Number(raw.status.latestScoringPeriod),
    rosterSize,
    rosterLimit,
    addsUsedThisWeek: used,
    addsAllowedThisWeek: allowed,
    problems,
  };
}

/** Re-checks everything, sends one transaction, and confirms it against the roster. Never retries. */
export async function applyAddDrop(
  data: NormalizedLeagueData,
  teamId: number,
  memberId: string,
  add: AddDropPlayer,
  drop: AddDropPlayer | null,
  previewKind: AddDropCheck['kind'],
  options: { dryRun: boolean }
): Promise<AddDropResult> {
  let check: AddDropCheck;
  try {
    check = await checkAddDrop(data, teamId, add, drop);
  } catch {
    return { outcome: 'blocked', message: "Couldn't reach ESPN, so nothing was sent.", diagnostics: {} };
  }
  if (check.kind !== previewKind && check.problems.length === 0) {
    check.problems.push(`${add.name}'s waiver status changed. Review the move again.`);
  }
  if (check.problems.length > 0) {
    return { outcome: 'blocked', message: check.problems.join(' '), diagnostics: {} };
  }

  const payload = {
    isLeagueManager: false,
    teamId,
    type: check.kind,
    memberId,
    scoringPeriodId: check.scoringPeriodId,
    executionType: 'EXECUTE',
    items: [
      { playerId: add.playerId, type: 'ADD', toTeamId: teamId },
      ...(drop ? [{ playerId: drop.playerId, type: 'DROP', fromTeamId: teamId }] : []),
    ],
  };
  const request = JSON.parse(redact(JSON.stringify(payload)));
  if (options.dryRun) {
    return {
      outcome: 'dry-run',
      message: 'All checks passed. Nothing was sent to ESPN.',
      diagnostics: { request },
    };
  }

  const { status, response } = await postTransaction(data.seasonId, data.leagueId, payload);
  const diagnostics = { request, status, response };
  const accepted = status !== undefined && status >= 200 && status < 300;

  let done: boolean | null = null;
  try {
    const roster = new Set((await readTeam(data, teamId)).entries.map((e) => Number(e.playerId)));
    done = roster.has(add.playerId) && (!drop || !roster.has(drop.playerId));
  } catch {
    done = null;
  }
  if (done) return { outcome: 'verified', message: `${add.name} is on your team.`, diagnostics };
  if (accepted && check.kind === 'WAIVER') {
    return {
      outcome: 'submitted',
      message: 'ESPN accepted your waiver claim. It will be decided when waivers run.',
      diagnostics,
    };
  }
  if (status !== undefined && !accepted && done === false) {
    return {
      outcome: 'rejected',
      message: `ESPN refused the move (${status}). ${espnMessage(response)}`.trim(),
      diagnostics,
    };
  }
  return {
    outcome: 'unknown',
    message: "Couldn't confirm the move. Check your team in the ESPN app before trying again.",
    diagnostics,
  };
}
