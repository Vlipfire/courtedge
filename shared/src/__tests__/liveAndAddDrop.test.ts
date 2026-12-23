import { afterEach, describe, expect, it } from 'vitest';
import { applyValuations } from '../analytics/valuationEngine';
import { getEmbeddedSnapshotBundle } from '../espnBrowserClient';
import { parseLiveGames, parseLiveMatchup, parseOnCourt } from '../live/liveMatchup';
import { convertToNineCatDemo, normalizeEspnBundle } from '../normalizer';
import { fetchTransport, setHttpTransport, type HttpRequest } from '../transport/httpTransport';
import { applyAddDrop, checkAddDrop } from '../write/addDrop';

const data = applyValuations(normalizeEspnBundle(getEmbeddedSnapshotBundle(), 'snapshot'), []);
const event = (id: string, state: string, period: number, clock: number) => ({
  id, shortName: 'A @ B', status: { period, clock, type: { state, shortDetail: '' } }, competitions: [{ competitors: [] }],
});

describe('live matchup', () => {
  it('works out the time left in a game', () => {
    const left = (...a: [string, number, number]) => parseLiveGames({ events: [event('1', ...a)] })[0].minutesLeft;
    expect(left('pre', 0, 0)).toBe(48);
    expect(left('in', 3, 360)).toBe(18);
    expect(left('in', 2, 0)).toBe(24);
    expect(left('in', 5, 120)).toBe(2);
    expect(left('post', 4, 0)).toBe(0);
  });

  const player = data.teams[0].roster[0];
  const entry = (slot: number, points: number, id = player.id) => ({
    playerId: id, lineupSlotId: slot,
    playerPoolEntry: { player: { fullName: 'P', proTeamId: 1, stats: [
      { scoringPeriodId: 63, statSourceId: 0, statSplitTypeId: 5, appliedTotal: 99, stats: {} },
      { scoringPeriodId: 64, statSourceId: 0, statSplitTypeId: 5, appliedTotal: points, stats: { '0': 12 } },
    ] } },
  });
  const raw = (extra = {}) => ({
    status: { latestScoringPeriod: 64, currentMatchupPeriod: 10 },
    schedule: [{ matchupPeriodId: 10,
      home: { teamId: 2, totalPointsLive: 80, rosterForCurrentScoringPeriod: { appliedStatTotal: 0, entries: [] }, ...extra },
      away: { teamId: 5, totalPointsLive: 100, rosterForCurrentScoringPeriod: { appliedStatTotal: 10, entries: [entry(0, 10), entry(12, 7, 42)] }, ...extra } }],
  });
  const league = { ...data, proSchedule: { 1: { 64: [{ id: 9, scoringPeriodId: 64, date: 1, homeProTeamId: 1, awayProTeamId: 2, statsOfficial: false }] } } };
  const parse = (state: string, l: any = league, extra = {}) =>
    parseLiveMatchup(raw(extra), { events: [event('9', state, 3, 0)] }, 5, l, new Map([[player.id, { ...player, blendedFPG: 40, playProbability: 1 }]]), 0);

  it("uses only today's stats and projects starters over the time left", () => {
    const live = parse('in');
    expect(live.me.weekTotal).toBe(100);
    expect(live.opponent?.weekTotal).toBe(80);
    expect(live.me.players[0].points).toBe(10);
    expect(live.me.projectedToday).toBeCloseTo(10 + 40 * (12 / 48));
    expect(live.me.startersLive).toBe(1);
    expect(parse('post').me.projectedToday).toBe(10);
  });

  it('compares categories and treats turnovers as lower-is-better', () => {
    const nine = { ...convertToNineCatDemo(data), proSchedule: league.proSchedule };
    const score = (v: number) => ({ cumulativeScore: { scoreByStat: { '0': { score: v }, '11': { score: v } } } });
    const r: any = raw();
    Object.assign(r.schedule[0].away, score(9));
    Object.assign(r.schedule[0].home, score(5));
    const live = parseLiveMatchup(r, { events: [] }, 5, nine, new Map(), 0);
    expect(live.categories.find((c) => c.statId === '0')?.leader).toBe('mine');
    expect(live.categories.find((c) => c.statId === '11')?.leader).toBe('theirs');
  });

  it('trusts the on-court flag only with five players per team', () => {
    const team = (n: number) => ({ statistics: [{ athletes: Array.from({ length: 9 }, (_, i) => ({ active: i < n, athlete: { id: String(i) } })) }] });
    expect(parseOnCourt({ boxscore: { players: [team(5), team(5)] } })).toHaveLength(10);
    expect(parseOnCourt({ boxscore: { players: [team(5), team(9)] } })).toEqual([]);
    expect(parseOnCourt({})).toEqual([]);
  });
});

describe('add/drop', () => {
  afterEach(() => setHttpTransport(fetchTransport));
  const add = { playerId: 900, name: 'New Guy' };
  const drop = { playerId: 1, name: 'Old Guy' };
  let posts: HttpRequest[];
  let roster: number[];
  const setup = (o: { status?: string; used?: number; droppable?: boolean; post?: () => { status: number; body: string } } = {}) => {
    posts = [];
    roster = Array.from({ length: 11 }, (_, i) => i + 1);
    setHttpTransport({ supportsEspnLogin: true, async request(r) {
      if (r.method === 'POST') {
        posts.push(r);
        if (o.post) return o.post();
        roster = [...roster.filter((id) => id !== 1), 900];
        return { status: 200, body: '{}' };
      }
      const body = r.url.includes('kona_player_info')
        ? { players: [{ id: 900, status: o.status ?? 'FREEAGENT', player: {} }, { id: 1, status: 'ONTEAM', player: { droppable: o.droppable ?? true } }] }
        : { status: { latestScoringPeriod: 64, currentMatchupPeriod: 10 }, teams: [{ id: 5, transactionCounter: { matchupAcquisitionTotals: { '10': o.used ?? 3 } }, roster: { entries: roster.map((id) => ({ playerId: id, lineupSlotId: 12, playerPoolEntry: {} })) } }] };
      return { status: 200, body: JSON.stringify(body) };
    } });
  };
  const go = (dryRun = false, kind: 'FREEAGENT' | 'WAIVER' = 'FREEAGENT') => applyAddDrop(data, 5, '{M}', add, drop, kind, { dryRun });

  it('reports the weekly add limit', async () => {
    setup();
    expect(await checkAddDrop(data, 5, add, drop)).toMatchObject({ addsUsedThisWeek: 3, addsAllowedThisWeek: 7, problems: [] });
  });

  it('dry run sends nothing; a real move is sent once and verified', async () => {
    setup();
    expect((await go(true)).outcome).toBe('dry-run');
    expect(posts).toHaveLength(0);
    expect((await go()).outcome).toBe('verified');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0].body!).items).toEqual([
      { playerId: 900, type: 'ADD', toTeamId: 5 }, { playerId: 1, type: 'DROP', fromTeamId: 5 },
    ]);
  });

  it.each([
    [{ status: 'ONTEAM' }, /no longer available/],
    [{ used: 7 }, /all 7 adds/],
    [{ droppable: false }, /can't-drop/],
    [{ status: 'WAIVERS' }, /waiver status changed/],
  ])('blocks unsafe moves %#', async (opts, message) => {
    setup(opts);
    const res = await go();
    expect(res.outcome).toBe('blocked');
    expect(res.message).toMatch(message);
    expect(posts).toHaveLength(0);
  });

  it('requires a drop when the roster is full', async () => {
    setup();
    expect((await checkAddDrop(data, 5, add, null)).problems.join()).toMatch(/roster is full/);
  });

  it('separates waiver claims, refusals and unconfirmed moves', async () => {
    setup({ status: 'WAIVERS', post: () => ({ status: 200, body: '{}' }) });
    expect((await go(false, 'WAIVER')).outcome).toBe('submitted');
    setup({ post: () => ({ status: 409, body: '{}' }) });
    expect((await go()).outcome).toBe('rejected');
    setup({ post: () => ({ status: 200, body: '{}' }) });
    expect((await go()).outcome).toBe('unknown');
  });
});
