import { optimizeDailyLineup } from '../analytics/lineupEngine';
import { BENCH_SLOT_ID, IR_SLOT_ID, SLOT_MAP } from '../constants';
import type { InjuryOverride, NormalizedLeagueData, NormalizedPlayer } from '../types';

/** One rostered player on one specific day, read fresh from ESPN. */
export interface DayPlayer {
  playerId: number;
  name: string;
  slotId: number;
  eligibleSlots: number[];
  proTeamId: number;
  injuryStatus: string;
  /** ESPN's own lock flag for this day. */
  espnLocked: boolean;
}

export interface DayRoster {
  leagueId: number;
  seasonId: number;
  teamId: number;
  scoringPeriodId: number;
  /** ESPN's current day when this was read. */
  currentScoringPeriodId: number;
  players: DayPlayer[];
}

/** playerId -> lineupSlotId. Players left out keep their current slot. */
export type LineupTarget = Record<number, number>;

export interface LineupMove {
  playerId: number;
  name: string;
  fromSlotId: number;
  toSlotId: number;
}

export interface LineupDiff {
  scoringPeriodId: number;
  moves: LineupMove[];
  /** Reasons this must not be sent. Empty when it is safe. */
  problems: string[];
}

type League = Pick<NormalizedLeagueData, 'settings' | 'proSchedule' | 'scoreboard'>;

const IR_STATUSES = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION']);

export const slotName = (slotId: number) => SLOT_MAP[slotId] ?? `Slot ${slotId}`;

/**
 * Why a player can't be moved on this day, or null if they can. Any one signal is enough to lock:
 * ESPN's flag, a tip-off time that has passed, or a game the scoreboard shows as started.
 */
export function getLockReason(
  player: DayPlayer,
  day: DayRoster,
  league: League,
  nowMs: number
): string | null {
  if (day.scoringPeriodId < day.currentScoringPeriodId) return 'This day is over';
  if (player.espnLocked) return 'Locked by ESPN';
  const games = league.proSchedule[player.proTeamId]?.[day.scoringPeriodId] ?? [];
  for (const g of games) {
    const live = league.scoreboard.find((s) => s.id === String(g.id));
    if (g.statsOfficial || live?.statusState === 'in' || live?.statusState === 'post') {
      return 'Game has started';
    }
    if (g.date > 0 && g.date <= nowMs) return 'Past tip-off';
  }
  return null;
}

export function canPlay(player: DayPlayer, slotId: number): boolean {
  if (slotId === BENCH_SLOT_ID) return true;
  if (!player.eligibleSlots.includes(slotId)) return false;
  return slotId !== IR_SLOT_ID || IR_STATUSES.has(player.injuryStatus);
}

export function diffLineup(
  day: DayRoster,
  target: LineupTarget,
  league: League,
  nowMs: number
): LineupDiff {
  const { settings } = league;
  const moves: LineupMove[] = [];
  const problems: string[] = [];
  const used: Record<number, number> = {};
  const known = new Set(day.players.map((p) => p.playerId));

  for (const id of Object.keys(target).map(Number)) {
    if (!known.has(id)) problems.push(`Player ${id} is not on this roster.`);
  }

  for (const p of day.players) {
    const to = target[p.playerId] ?? p.slotId;
    used[to] = (used[to] ?? 0) + 1;
    if (to === p.slotId) continue;
    moves.push({ playerId: p.playerId, name: p.name, fromSlotId: p.slotId, toSlotId: to });
    const lock = getLockReason(p, day, league, nowMs);
    if (lock) problems.push(`${p.name} can't be moved: ${lock.toLowerCase()}.`);
    if (!canPlay(p, to)) problems.push(`${p.name} isn't eligible for ${slotName(to)}.`);
  }

  if (moves.length > 0) {
    for (const [slot, count] of Object.entries(used)) {
      const slotId = Number(slot);
      if (slotId === BENCH_SLOT_ID) continue;
      const limit = settings.lineupSlotCounts[slotId] ?? 0;
      if (count > limit) {
        problems.push(`Too many players at ${slotName(slotId)} (${count} of ${limit}).`);
      }
    }
    // Activating from IR needs an open spot on the main roster.
    const irBefore = day.players.filter((p) => p.slotId === IR_SLOT_ID).length;
    const irAfter = used[IR_SLOT_ID] ?? 0;
    const mainSpots = settings.activeSlots.length + settings.benchSlotCount;
    if (irAfter < irBefore && day.players.length - irAfter > mainSpots) {
      problems.push('Your roster is full. Drop a player before activating someone from IR.');
    }
  }

  return { scoringPeriodId: day.scoringPeriodId, moves, problems };
}

/**
 * Moves a player to a slot, swapping with whoever is there. The displaced player takes the vacated
 * slot when eligible, otherwise the bench. Returns an error message when the move isn't allowed.
 */
export function movePlayer(
  day: DayRoster,
  target: LineupTarget,
  playerId: number,
  toSlotId: number,
  displacedId: number | null,
  league: League,
  nowMs: number
): { target: LineupTarget } | { error: string } {
  const player = day.players.find((p) => p.playerId === playerId);
  if (!player) return { error: 'Player not found.' };
  const displaced = day.players.find((p) => p.playerId === displacedId) ?? null;
  for (const p of [player, displaced]) {
    const lock = p && getLockReason(p, day, league, nowMs);
    if (p && lock) return { error: `${p.name}: ${lock.toLowerCase()}.` };
  }
  if (!canPlay(player, toSlotId)) {
    return { error: `${player.name} isn't eligible for ${slotName(toSlotId)}.` };
  }
  const next = { ...target, [playerId]: toSlotId };
  if (displaced) {
    const vacated = target[playerId] ?? player.slotId;
    next[displaced.playerId] = canPlay(displaced, vacated) ? vacated : BENCH_SLOT_ID;
  }
  return { target: next };
}

/**
 * Best lineup for a day given what ESPN has already locked. Locked players keep their slots, the
 * existing exact optimizer fills the rest, and players are only moved when it changes who starts.
 */
export function optimizeDay(
  day: DayRoster,
  playersById: Map<number, NormalizedPlayer>,
  league: League,
  nowMs: number,
  injuryOverrides?: Record<number, InjuryOverride>
): LineupTarget {
  const target: LineupTarget = Object.fromEntries(day.players.map((p) => [p.playerId, p.slotId]));
  const openSlots = [...league.settings.activeSlots];
  const movable: DayPlayer[] = [];
  for (const p of day.players) {
    if (p.slotId === IR_SLOT_ID) continue;
    if (!getLockReason(p, day, league, nowMs)) {
      movable.push(p);
      continue;
    }
    const i = openSlots.indexOf(p.slotId);
    if (i >= 0) openSlots.splice(i, 1);
  }

  const candidates = movable.map((p) => {
    const full = playersById.get(p.playerId);
    if (!full) throw new Error(`Roster changed: ${p.name} isn't loaded yet. Refresh and try again.`);
    return { ...full, lineupSlotId: p.slotId, eligibleSlots: p.eligibleSlots };
  });
  const best = optimizeDailyLineup(
    candidates,
    day.scoringPeriodId,
    { ...league.settings, activeSlots: openSlots },
    league.proSchedule,
    injuryOverrides
  );
  const starterIds = new Set(best.assignments.flatMap((a) => (a.player ? [a.player.id] : [])));
  const starters = movable.filter((p) => starterIds.has(p.playerId));
  const placed = placeWithFewestMoves(starters, openSlots);

  const free = [...openSlots];
  for (const slotId of placed.values()) free.splice(free.indexOf(slotId), 1);
  for (const p of movable) {
    const slot = placed.get(p.playerId);
    if (slot !== undefined) {
      target[p.playerId] = slot;
      continue;
    }
    // Not starting: leave them where they are if nobody needs the spot.
    const i = free.indexOf(p.slotId);
    if (i >= 0) free.splice(i, 1);
    else target[p.playerId] = BENCH_SLOT_ID;
  }
  return target;
}

function placeWithFewestMoves(starters: DayPlayer[], slots: number[]): Map<number, number> {
  let best: number[] | null = null;
  let bestKept = -1;
  const pick: number[] = [];
  const taken = new Array(slots.length).fill(false);
  const visit = (i: number, kept: number) => {
    if (kept + (starters.length - i) <= bestKept) return;
    if (i === starters.length) {
      best = [...pick];
      bestKept = kept;
      return;
    }
    const p = starters[i];
    const order = slots
      .map((_, s) => s)
      .sort((a, b) => Number(slots[b] === p.slotId) - Number(slots[a] === p.slotId));
    const tried = new Set<number>();
    for (const s of order) {
      if (taken[s] || tried.has(slots[s]) || !p.eligibleSlots.includes(slots[s])) continue;
      tried.add(slots[s]);
      taken[s] = true;
      pick[i] = slots[s];
      visit(i + 1, kept + (slots[s] === p.slotId ? 1 : 0));
      taken[s] = false;
    }
  };
  visit(0, 0);
  return new Map(starters.map((p, i) => [p.playerId, best![i]]));
}
