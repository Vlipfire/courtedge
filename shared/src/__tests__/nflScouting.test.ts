import { afterEach, describe, expect, it } from 'vitest';
import { analyzeNflForm, parseNflGames, rankMatchups, scoringRange, summarizeUsage } from '../nfl/nflForm';
import { getEmbeddedSleeperSnapshot } from '../nfl/nflClient';
import { normalizeSleeperBundle } from '../nfl/nflNormalizer';
import { espnIdOf, fetchNextGames, fetchNflNews, fetchNflStatuses, sleeperIdOf, withLiveStatus } from '../nfl/nflScouting';
import { parseNews } from '../insights/playerNews';
import { fetchTransport, setHttpTransport } from '../transport/httpTransport';

const PPR = { rec: 1, rec_yd: 0.1, rec_td: 6, rush_yd: 0.1, rush_td: 6, fum_lost: -2 };
const week = (n: number, stats: Record<string, number>, opponent = 'BAL') => ({
  week: n, opponent, is_away_team: n % 2 === 0, stats: { gp: 1, off_snp: 50, tm_off_snp: 60, ...stats },
});
const weeks = (rows: Array<Record<string, number>>) =>
  Object.fromEntries(rows.map((r, i) => [String(i + 1), week(i + 1, r)]));

const league = () => normalizeSleeperBundle(getEmbeddedSleeperSnapshot());

afterEach(() => setHttpTransport(fetchTransport));

describe('football game logs', () => {
  it('skips byes and games the player sat out, and works out shares', () => {
    const raw: any = {
      1: week(1, { rec_tgt: 10, rec: 6, rec_yd: 80 }),
      2: null,
      3: week(3, { off_snp: 0 }),
      4: week(4, { rec_tgt: 5, rec: 5, rec_yd: 50 }),
    };
    const team = { 1: week(1, { rec_tgt: 40, rush_att: 25 }), 4: week(4, { rec_tgt: 20 }, 'PIT') };
    const games = parseNflGames(raw, team, PPR, 'WR');
    expect(games.map((g) => g.week)).toEqual([1, 4]);
    expect(games[0]).toMatchObject({ points: 14, targetShare: 0.25, isAway: false });
    expect(games[0].snapShare).toBeCloseTo(50 / 60);
    // A traded player's old games were against other opponents, so the new team's totals don't apply.
    expect(games[1].targetShare).toBeNull();
  });

  it('uses standard points for kickers when the league scoring has no kicking values', () => {
    const raw = { 1: week(1, { off_snp: 0, pts_std: 9, fgm: 3 }) };
    expect(parseNflGames(raw, null, PPR, 'K')[0].points).toBe(9);
  });
});

describe('football form', () => {
  const steady = { rec_tgt: 6, rec: 4, rec_yd: 50 };
  it('credits a bigger workload and adds up to the change', () => {
    const big = { rec_tgt: 12, rec: 8, rec_yd: 100 };
    const f = analyzeNflForm(parseNflGames(weeks([steady, steady, steady, steady, steady, big, big]), null, PPR, 'WR'), PPR, 'WR')!;
    expect(f).toMatchObject({ trend: 'hot', recentGames: 2 });
    expect(f.change).toBeCloseTo(9);
    expect(f.drivers[0]).toMatchObject({ key: 'targets' });
    expect(f.drivers.reduce((s, d) => s + d.impact, 0)).toBeCloseTo(f.change);
    expect(f.outlookText).toContain('bigger workload');
  });

  it('warns when the change is mostly touchdowns', () => {
    const lucky = { ...steady, rec_td: 2 };
    const f = analyzeNflForm(parseNflGames(weeks([steady, steady, steady, steady, lucky, lucky]), null, PPR, 'WR'), PPR, 'WR')!;
    expect(f.drivers[0]).toMatchObject({ key: 'touchdowns', impact: 12 });
    expect(f.outlookText).toContain('hard to keep up');
  });

  it('needs at least five games', () => {
    expect(analyzeNflForm(parseNflGames(weeks([steady, steady, steady, steady]), null, PPR, 'WR'), PPR, 'WR')).toBeNull();
  });

  it('summarizes role and scoring range', () => {
    const games = parseNflGames(weeks([steady, steady, steady, steady]), null, PPR, 'WR');
    expect(summarizeUsage(games, 'WR')!.rows.map((r) => r.label)).toEqual(['Snaps played', 'Targets', 'Air yards', 'Red-zone targets']);
    expect(scoringRange(games)!.median).toBeCloseTo(9);
  });
});

describe('football sources', () => {
  it('turns HTML codes in headlines into plain text', () => {
    const [n] = parseNews({ feed: [{ id: 1, type: 'Rotowire', headline: 'the Seahawks&#39; site &amp; more &odd;' }] });
    expect(n.headline).toBe("the Seahawks' site & more &odd;");
  });

  it('ranks the defense allowing the most per game first', () => {
    const r = rankMatchups({ BAL: { gp: 10, fan_pts_allow_wr: 200 }, CIN: { gp: 5, fan_pts_allow_wr: 150 } }, ['BAL', 'CIN', 'NYJ'], 'WR');
    expect([r.get('CIN'), r.get('BAL'), r.get('NYJ')]).toEqual([1, 2, undefined]);
  });

  it('matches Sleeper and ESPN ids both ways', () => {
    const data = league();
    const chase = [...data.teams.flatMap((t) => t.players), ...data.freeAgents].find((p) => p.fullName === "Ja'Marr Chase")!;
    expect(espnIdOf(chase, data)).toBe(4362628);
    expect(sleeperIdOf({ ...chase, id: 'espn-4362628' }, data)).toBe(chase.id);
    expect(espnIdOf({ ...chase, position: 'DEF' }, data)).toBeNull();
  });

  it('updates injury status and the projection that depends on it', () => {
    const p = { ...league().teams[0].players[0], injuryStatus: 'ACTIVE', healthyWeeklyProjPts: 10, weeklyProjPts: 10 };
    expect(withLiveStatus(p, { injuryStatus: 'INJURY_RESERVE', weekOutlook: '' })).toMatchObject({ injuryStatus: 'IR', weeklyProjPts: 0 });
    expect(withLiveStatus(p, undefined)).toBe(p);
  });

  it('asks for football news and maps schedule and status back to our players', async () => {
    const data = { ...league(), currentWeek: 16, season: '2099' };
    const chase = [...data.teams.flatMap((t) => t.players), ...data.freeAgents].find((p) => p.fullName === "Ja'Marr Chase")!;
    const urls: string[] = [];
    setHttpTransport({
      supportsEspnLogin: false,
      async request({ url }) {
        urls.push(url);
        const body = url.includes('/schedule/')
          ? [{ week: 16, home: 'IND', away: 'CIN' }, { week: 18, home: 'CIN', away: 'CLE' }]
          : url.includes('/v1/stats/')
            ? { IND: { gp: 14, fan_pts_allow_wr: 400 }, CLE: { gp: 14, fan_pts_allow_wr: 300 } }
            : url.includes('/news/')
              ? { feed: [] }
              : { players: [{ id: 4362628, player: { injuryStatus: 'QUESTIONABLE', outlooks: { outlooksByWeek: { 16: 'Preview' } } } }] };
        return { status: 200, body: JSON.stringify(body) };
      },
    });
    expect(await fetchNextGames(data, chase)).toEqual([
      { week: 16, opponent: 'IND', isAway: true, matchupRank: 1 },
      { week: 17, opponent: null, isAway: false, matchupRank: null },
      { week: 18, opponent: 'CLE', isAway: false, matchupRank: 2 },
    ]);
    expect(await fetchNflStatuses(data, [chase])).toEqual({ [chase.id]: { injuryStatus: 'QUESTIONABLE', weekOutlook: 'Preview' } });
    await fetchNflNews(data, [chase], 10);
    expect(urls.some((u) => u.includes('/games/ffl/news/players?limit=10&playerId=4362628'))).toBe(true);
  });
});
