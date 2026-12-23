import { describe, expect, it } from 'vitest';
import { STANDARD_ESPN_POINTS_WEIGHTS as W } from '../constants';
import { parseNews } from '../insights/playerNews';
import { analyzeStreak, splitByTeammate, type GameLine } from '../insights/streak';

const line = (sp: number, o: Record<string, number> = {}): GameLine => {
  const s: Record<string, number> = { '40': 24, '14': 10, '13': 5, '18': 2, '17': 1, '16': 2, '15': 2, '6': 5, '3': 2, '2': 1, '1': 1, '11': 1, ...o };
  s['0'] = 2 * s['13'] + s['17'] + s['15'];
  return { scoringPeriodId: sp, stats: s };
};
const season = (recent: Record<string, number>, n = 3) => [
  ...Array.from({ length: 10 }, (_, i) => line(i + 1)),
  ...Array.from({ length: n }, (_, i) => line(i + 11, recent)),
];
const top = (games: GameLine[]) => analyzeStreak(games, W)!;

describe('streak analysis', () => {
  it('drivers always add up to the change', () => {
    const r = top(season({ '40': 33, '14': 17, '13': 11, '6': 9, '3': 6, '2': 3, '11': 3 }));
    expect(r.drivers.reduce((s, d) => s + d.impact, 0)).toBeCloseTo(r.change, 6);
  });

  it('credits minutes when everything simply scales with playing time', () => {
    const scaled = Object.fromEntries(Object.entries(line(1).stats).map(([k, v]) => [k, v * 1.5]));
    const r = top(season(scaled));
    expect(r.trend).toBe('hot');
    expect(r.drivers[0].key).toBe('minutes');
    expect(r.drivers.slice(1).every((d) => Math.abs(d.impact) < 1e-6)).toBe(true);
    expect(r.outlook).toBe('role');
  });

  it('calls hot shooting volatile', () => {
    const r = top(season({ '13': 9 }));
    expect(r.drivers[0].key).toBe('shooting');
    expect(r.outlook).toBe('volatile');
    expect(r.outlookText).toMatch(/cool off/);
  });

  it('describes cold shooting as likely to recover', () => {
    const r = top(season({ '13': 1 }));
    expect(r.trend).toBe('cold');
    expect(r.outlookText).toMatch(/bounce back/);
  });

  it('finds a short streak instead of diluting it, and stays quiet without enough games', () => {
    expect(top(season({ '3': 9 })).recentGames).toBe(3);
    expect(top(season({ '3': 9 }, 6)).recentGames).toBe(6);
    expect(top(season({})).trend).toBe('steady');
    expect(analyzeStreak(season({}).slice(0, 7), W)).toBeNull();
  });

  it('ignores games the player missed', () => {
    const dnp: GameLine = { scoringPeriodId: 14, stats: {} };
    expect(top([...season({ '3': 9 }), dnp]).recentGames).toBe(3);
  });

  it('splits results by whether a teammate played', () => {
    const mine = season({ '3': 9 });
    const mate = Array.from({ length: 10 }, (_, i) => line(i + 1)).concat({ scoringPeriodId: 11, stats: {} });
    const s = splitByTeammate(mine, mate, W)!;
    expect([s.withGames, s.withoutGames]).toEqual([10, 3]);
    expect(s.withoutAverage).toBeGreaterThan(s.withAverage);
    expect(splitByTeammate(mine, mine, W)).toBeNull();
  });
});

describe('news', () => {
  it('keeps notes and article summaries, newest first, with only ESPN links', () => {
    const items = parseNews({ feed: [
      { id: 1, type: 'Story', published: '2026-12-20T00:00:00Z', headline: 'Old', description: 'Sum', story: '<p>full</p>', links: { web: { href: 'https://www.espn.com/a' } } },
      { id: 2, type: 'Rotowire', published: '2026-12-21T00:00:00Z', headline: 'New', story: 'Why', playerId: 7 },
      { id: 2, type: 'Rotowire', published: '2026-12-21T00:00:00Z', headline: 'New', story: 'Why', playerId: 7 },
      { id: 3, type: 'Media', published: '2026-12-22T00:00:00Z', headline: 'Video' },
      { id: 4, type: 'Story', published: '2026-12-19T00:00:00Z', headline: 'Bad', links: { web: { href: 'https://espn.com.evil.com/a' } } },
    ] });
    expect(items.map((n) => n.id)).toEqual(['2', '1', '4']);
    expect(items[0]).toMatchObject({ kind: 'note', body: 'Why', playerId: 7 });
    expect(items[1]).toMatchObject({ body: 'Sum', url: 'https://www.espn.com/a' });
    expect(items[2].url).toBeNull();
  });
});
