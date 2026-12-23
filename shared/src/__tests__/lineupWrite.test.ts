import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyValuations } from '../analytics/valuationEngine';
import { getEmbeddedSnapshotBundle } from '../espnBrowserClient';
import { normalizeEspnBundle } from '../normalizer';
import { fetchTransport, setHttpTransport, type HttpRequest } from '../transport/httpTransport';
import type { NormalizedLeagueData } from '../types';
import { applyLineupMoves } from '../write/espnWriteClient';
import {
  diffLineup,
  getLockReason,
  movePlayer,
  optimizeDay,
  type DayRoster,
} from '../write/lineupPlan';

const BE = 12;
const IR = 13;
const MEMBER = '{12345678-ABCD-1234-ABCD-1234567890AB}';
const NOW = 1_000_000;
const base = applyValuations(normalizeEspnBundle(getEmbeddedSnapshotBundle(), 'snapshot'), []);
const roster = base.teams[0].roster.slice(0, 8);

let league: NormalizedLeagueData;
let day: DayRoster;

/** Eight real players; slots PG..UT then bench. Every team has one game, tipping off in the future. */
beforeEach(() => {
  const slots = [0, 1, 2, 3, 4, 11, BE, BE];
  day = {
    leagueId: 1, seasonId: 2027, teamId: 5, scoringPeriodId: 64, currentScoringPeriodId: 64,
    players: roster.map((p, i) => ({
      playerId: p.id, name: p.fullName, slotId: slots[i],
      eligibleSlots: [0, 1, 2, 3, 4, 11, 12, 13],
      proTeamId: i + 1, injuryStatus: 'ACTIVE', espnLocked: false,
    })),
  };
  const proSchedule: NormalizedLeagueData['proSchedule'] = {};
  for (let t = 1; t <= 30; t++) {
    const game = (sp: number) => [{ id: t * 100 + sp, scoringPeriodId: sp, date: NOW + 1000, homeProTeamId: t, awayProTeamId: 0, statsOfficial: false }];
    proSchedule[t] = { 64: game(64), 65: game(65) };
  }
  league = { ...base, proSchedule, scoreboard: [] };
});

const players = () =>
  new Map(roster.map((p, i) => [p.id, { ...p, proTeamId: i + 1, playProbability: 1 }]));

describe('locks', () => {
  it('locks on any one signal', () => {
    const p = day.players[0];
    expect(getLockReason(p, day, league, NOW)).toBeNull();
    expect(getLockReason({ ...p, espnLocked: true }, day, league, NOW)).toMatch(/ESPN/);
    expect(getLockReason(p, day, league, NOW + 1000)).toMatch(/tip-off/);
    const live: any = { id: '164', statusState: 'in' };
    expect(getLockReason(p, day, { ...league, scoreboard: [live] }, NOW)).toMatch(/started/);
    expect(getLockReason(p, { ...day, scoringPeriodId: 63 }, league, NOW)).toMatch(/over/);
  });

  it('refuses to swap a locked player in or out', () => {
    day.players[0].espnLocked = true;
    const [locked, , , , , , bench] = day.players;
    const res = movePlayer(day, {}, bench.playerId, 0, locked.playerId, league, NOW);
    expect(res).toHaveProperty('error');
    const diff = diffLineup(day, { [locked.playerId]: BE }, league, NOW);
    expect(diff.problems.join()).toMatch(/can't be moved/);
  });
});

describe('diff', () => {
  it('returns only the players who move', () => {
    const [pg, , , , , , bench] = day.players;
    const res = movePlayer(day, {}, bench.playerId, 0, pg.playerId, league, NOW);
    const { moves, problems } = diffLineup(day, (res as any).target, league, NOW);
    expect(problems).toEqual([]);
    expect(moves.map((m) => [m.playerId, m.fromSlotId, m.toSlotId])).toEqual([
      [pg.playerId, 0, BE],
      [bench.playerId, BE, 0],
    ]);
  });

  it('sends a displaced player to the bench when they cannot take the vacated slot', () => {
    const [pg, sg] = day.players;
    sg.eligibleSlots = [1, 12];
    const res: any = movePlayer(day, {}, pg.playerId, 1, sg.playerId, league, NOW);
    expect(res.target).toEqual({ [pg.playerId]: 1, [sg.playerId]: BE });
  });

  it('catches overfilled slots, ineligible slots and strangers', () => {
    const [, , , , , , a] = day.players;
    expect(diffLineup(day, { [a.playerId]: 0 }, league, NOW).problems.join()).toMatch(/Too many/);
    a.eligibleSlots = [12];
    expect(diffLineup(day, { [a.playerId]: 0 }, league, NOW).problems.join()).toMatch(/eligible/);
    expect(diffLineup(day, { 999: 0 }, league, NOW).problems.join()).toMatch(/not on this roster/);
  });

  it('allows IR only for injured players and only when there is room to activate', () => {
    const withIr = { ...league, settings: { ...league.settings, benchSlotCount: 2, lineupSlotCounts: { ...league.settings.lineupSlotCounts, [IR]: 1 } } };
    const p = day.players[6];
    expect(diffLineup(day, { [p.playerId]: IR }, withIr, NOW).problems.join()).toMatch(/eligible/);
    p.injuryStatus = 'OUT';
    expect(diffLineup(day, { [p.playerId]: IR }, withIr, NOW).problems).toEqual([]);
    p.slotId = IR;
    day.players.push({ ...day.players[7], playerId: 42, slotId: BE });
    expect(diffLineup(day, { [p.playerId]: BE }, withIr, NOW).problems.join()).toMatch(/roster is full/);
  });
});

describe('optimizeDay', () => {
  it('never moves locked players or uses their slots', () => {
    day.players[0].espnLocked = true;
    day.players[6].espnLocked = true;
    const target = optimizeDay(day, players(), league, NOW);
    expect(target[day.players[0].playerId]).toBe(0);
    expect(target[day.players[6].playerId]).toBe(BE);
    expect(diffLineup(day, target, league, NOW).problems).toEqual([]);
  });

  it('makes no moves when the right players already start', () => {
    const first = optimizeDay(day, players(), league, NOW);
    day.players.forEach((p) => (p.slotId = first[p.playerId]));
    expect(diffLineup(day, optimizeDay(day, players(), league, NOW), league, NOW).moves).toEqual([]);
  });

  it('starts a player with a game over one without', () => {
    league.proSchedule[1] = {};
    const target = optimizeDay(day, players(), league, NOW);
    expect(target[day.players[0].playerId]).toBe(BE);
  });
});

describe('applyLineupMoves', () => {
  let posts: HttpRequest[];
  let espn: Record<number, number>;
  afterEach(() => setHttpTransport(fetchTransport));

  const serve = (onPost: () => { status: number; body: string }) => {
    posts = [];
    espn = Object.fromEntries(day.players.map((p) => [p.playerId, p.slotId]));
    setHttpTransport({
      supportsEspnLogin: true,
      async request(r) {
        if (r.method === 'POST') {
          posts.push(r);
          return onPost();
        }
        const sp = Number(new URL(r.url).searchParams.get('scoringPeriodId'));
        return {
          status: 200,
          body: JSON.stringify({
            scoringPeriodId: sp,
            status: { latestScoringPeriod: 64 },
            teams: [{ id: 5, roster: { entries: day.players.map((p) => ({
              playerId: p.playerId, lineupSlotId: espn[p.playerId],
              playerPoolEntry: { lineupLocked: p.espnLocked, player: { fullName: p.name, eligibleSlots: p.eligibleSlots, proTeamId: p.proTeamId } },
            })) } }],
          }),
        };
      },
    });
  };
  const accept = () => {
    for (const i of JSON.parse(posts.at(-1)!.body!).items) espn[i.playerId] = i.toLineupSlotId;
    return { status: 200, body: '{}' };
  };
  const swap = () => {
    const [pg, , , , , , bench] = day.players;
    return diffLineup(day, { [pg.playerId]: BE, [bench.playerId]: 0 }, league, NOW).moves;
  };
  const apply = (dryRun = false) =>
    applyLineupMoves(day, swap(), MEMBER, league, { dryRun, now: () => NOW });

  it('dry run sends nothing and hides the member id', async () => {
    serve(accept);
    const res = await apply(true);
    expect(res.outcome).toBe('dry-run');
    expect(posts).toHaveLength(0);
    expect(JSON.stringify(res)).not.toContain(MEMBER);
  });

  it('sends one lineup-only transaction and verifies it', async () => {
    serve(accept);
    expect((await apply()).outcome).toBe('verified');
    expect(posts).toHaveLength(1);
    const body = JSON.parse(posts[0].body!);
    expect(body).toMatchObject({ type: 'ROSTER', teamId: 5, isLeagueManager: false, memberId: MEMBER, scoringPeriodId: 64 });
    expect(body.items.every((i: any) => i.type === 'LINEUP')).toBe(true);
  });

  it('uses the future type for later days', async () => {
    day = { ...day, scoringPeriodId: 65 };
    serve(accept);
    expect((await apply()).writeType).toBe('FUTURE_ROSTER');
  });

  it('stops if the lineup changed or a player locked after the preview', async () => {
    serve(accept);
    const moves = swap();
    espn[moves[0].playerId] = 11;
    expect((await applyLineupMoves(day, moves, MEMBER, league, { dryRun: false, now: () => NOW })).outcome).toBe('blocked');
    serve(accept);
    day.players[0].espnLocked = true;
    expect((await applyLineupMoves(day, moves, MEMBER, league, { dryRun: false, now: () => NOW })).outcome).toBe('blocked');
    expect(posts).toHaveLength(0);
  });

  it('reports refusals and never claims an unconfirmed success', async () => {
    serve(() => ({ status: 409, body: '{"details":[{"message":"Lineup locked"}]}' }));
    const refused = await apply();
    expect(refused.outcome).toBe('rejected');
    expect(refused.message).toMatch(/Lineup locked/);
    serve(() => ({ status: 200, body: '{}' }));
    expect((await apply()).outcome).toBe('unknown');
    expect(posts).toHaveLength(1);
  });

  it('checks the roster when the connection drops mid-send', async () => {
    serve(() => {
      accept();
      throw new Error('NETWORK');
    });
    expect((await apply()).outcome).toBe('verified');
  });
});
