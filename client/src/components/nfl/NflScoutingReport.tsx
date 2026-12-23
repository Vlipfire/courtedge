import React, { useEffect, useState } from 'react';
import type { NewsItem } from '../../../../shared/src/insights/playerNews';
import {
  fetchNextGames,
  fetchNflForm,
  fetchNflNews,
  fetchNflStatuses,
  type NflGame,
  type NflNextGame,
  type NflPlayerForm,
  type NflPlayerStatus,
} from '../../../../shared/src/nfl/nflScouting';
import type { NflNormalizedLeagueData, NflNormalizedPlayer } from '../../../../shared/src/nfl/nflTypes';
import { NewsCard } from '../NewsCard';
import { statusLabel } from './NflNewsView';

interface Props {
  player: NflNormalizedPlayer;
  data: NflNormalizedLeagueData;
}

type Loaded<T> = T | 'error' | null;

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
const whole = (g: NflGame, ...keys: string[]) => Math.round(keys.reduce((sum, k) => sum + (g.stats[k] ?? 0), 0));
const TD_KEYS = ['pass_td', 'rush_td', 'rec_td'];

const COLUMNS: Record<string, Array<[string, (g: NflGame) => number]>> = {
  QB: [['Cmp', (g) => whole(g, 'pass_cmp')], ['Att', (g) => whole(g, 'pass_att')], ['Yds', (g) => whole(g, 'pass_yd')], ['Int', (g) => whole(g, 'pass_int')], ['Rush', (g) => whole(g, 'rush_yd')], ['TD', (g) => whole(g, ...TD_KEYS)]],
  RB: [['Car', (g) => whole(g, 'rush_att')], ['Rush', (g) => whole(g, 'rush_yd')], ['Tgt', (g) => whole(g, 'rec_tgt')], ['Rec', (g) => whole(g, 'rec')], ['Yds', (g) => whole(g, 'rec_yd')], ['TD', (g) => whole(g, ...TD_KEYS)]],
  WR: [['Tgt', (g) => whole(g, 'rec_tgt')], ['Rec', (g) => whole(g, 'rec')], ['Yds', (g) => whole(g, 'rec_yd')], ['Air', (g) => whole(g, 'rec_air_yd')], ['TD', (g) => whole(g, ...TD_KEYS)]],
  K: [['FG', (g) => whole(g, 'fgm')], ['Att', (g) => whole(g, 'fga')], ['XP', (g) => whole(g, 'xpm')]],
  DEF: [['Pts', (g) => whole(g, 'pts_allow')], ['Sack', (g) => whole(g, 'sack')], ['Int', (g) => whole(g, 'int')], ['Fum', (g) => whole(g, 'fum_rec')], ['TD', (g) => whole(g, 'def_td')]],
};

function matchupText(rank: number): { text: string; color: string } {
  if (rank <= 10) return { text: `Good matchup (${rank} of 32)`, color: 'text-emerald-300' };
  if (rank >= 23) return { text: `Tough matchup (${rank} of 32)`, color: 'text-rose-300' };
  return { text: `Average matchup (${rank} of 32)`, color: 'text-slate-300' };
}

/** Mount with key={player.id} so switching players starts fresh. */
export const NflScoutingReport: React.FC<Props> = ({ player, data }) => {
  const [form, setForm] = useState<Loaded<NflPlayerForm | 'none'>>(null);
  const [next, setNext] = useState<Loaded<NflNextGame[]>>(null);
  const [status, setStatus] = useState<Loaded<NflPlayerStatus | 'none'>>(null);
  const [news, setNews] = useState<Loaded<NewsItem[]>>(null);

  useEffect(() => {
    let stale = false;
    const into = <T,>(p: Promise<T>, set: (v: T | 'error') => void) =>
      void p.then((v) => !stale && set(v), () => !stale && set('error'));
    into(fetchNflForm(data, player).then((r) => r ?? ('none' as const)), setForm);
    into(fetchNextGames(data, player), setNext);
    into(fetchNflStatuses(data, [player]).then((r) => r[player.id] ?? ('none' as const)), setStatus);
    into(fetchNflNews(data, [player], 15).then((r) => r.items), setNews);
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.id]);

  const loaded = form && typeof form === 'object' ? form : null;
  const live = status && typeof status === 'object' ? status : null;
  const columns = COLUMNS[player.position === 'TE' ? 'WR' : player.position] ?? COLUMNS.WR;
  const box = 'rounded-lg border border-slate-800 bg-[#0E1420] p-4 text-sm';
  const heading = 'mb-2 text-sm font-bold text-slate-200';

  return (
    <div className="mt-4 space-y-4">
      <section className={box}>
        <h3 className={heading}>This week</h3>
        {next === null && <p className="text-slate-400">Loading schedule...</p>}
        {next === 'error' && <p className="text-amber-300">Couldn't load the schedule.</p>}
        {Array.isArray(next) && next.length === 0 && (
          <p className="text-slate-400">{player.team === 'FA' ? 'Not on an NFL team right now.' : 'The regular season is over.'}</p>
        )}
        {Array.isArray(next) && next.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {next.map((g) => {
              const m = g.matchupRank ? matchupText(g.matchupRank) : null;
              return (
                <div key={g.week} className="rounded-lg bg-[#121824] p-2.5">
                  <div className="text-xs text-slate-400">Week {g.week}</div>
                  <div className="font-bold text-slate-100">{g.opponent ? `${g.isAway ? '@' : 'vs'} ${g.opponent}` : 'Bye'}</div>
                  {m && <div className={`text-xs ${m.color}`}>{m.text}</div>}
                </div>
              );
            })}
          </div>
        )}
        {Array.isArray(next) && next.some((g) => g.matchupRank) && (
          <p className="mt-2 text-xs text-slate-400">
            Rank 1 gives up the most fantasy points to {player.position}s this season.
          </p>
        )}
        {live && live.injuryStatus !== 'ACTIVE' && (
          <p className="mt-3 font-semibold text-amber-300">ESPN lists them as {statusLabel(live.injuryStatus).toLowerCase()}.</p>
        )}
        {status === 'error' && <p className="mt-3 text-amber-300">Couldn't check injury status with ESPN.</p>}
        {live?.weekOutlook && (
          <details className="mt-3 text-slate-300">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-sky-300">
              ESPN's preview for this week
            </summary>
            <p className="leading-relaxed">{live.weekOutlook}</p>
          </details>
        )}
      </section>

      {form === null && <p className="text-sm text-slate-400">Reading game logs...</p>}
      {form === 'error' && <p className="text-sm text-amber-300">Couldn't load game logs from Sleeper.</p>}
      {(form === 'none' || loaded?.games.length === 0) && (
        <p className="text-sm text-slate-400">No games played this season.</p>
      )}

      {loaded && loaded.games.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className={box}>
              <h3 className={heading}>What's behind recent form</h3>
              <Form form={loaded.form} />
              {loaded.range && (
                <div className="mt-4 grid grid-cols-3 gap-2 text-center tabular-nums">
                  {(
                    [
                      ['Bad week', loaded.range.low],
                      ['Typical', loaded.range.median],
                      ['Good week', loaded.range.high],
                    ] as const
                  ).map(([label, v]) => (
                    <div key={label} className="rounded-lg bg-[#121824] p-2">
                      <div className="text-xs text-slate-400">{label}</div>
                      <div className="text-base font-bold text-slate-100">{v.toFixed(1)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
            {loaded.usage && (
              <section className={box}>
                <h3 className={heading}>Role</h3>
                <table className="w-full tabular-nums">
                  <thead className="text-xs text-slate-400">
                    <tr>
                      <th className="text-left font-medium">Per game</th>
                      <th className="text-right font-medium">Season</th>
                      <th className="text-right font-medium">Last {loaded.usage.recentGames}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {loaded.usage.rows.map((r) => (
                      <tr key={r.label}>
                        <td className="py-1.5 text-slate-300">{r.label}</td>
                        {[r.season, r.recent].map((v, i) => (
                          <td key={i} className={`py-1.5 text-right ${i ? 'font-bold text-slate-50' : 'text-slate-400'}`}>
                            {r.unit === '%' ? `${Math.round(v)}%` : v.toFixed(1)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>

          <section className={box}>
            <h3 className={heading}>Game log</h3>
            {data.platform === 'espn' && (
              <p className="mb-2 text-xs text-slate-400">
                Points use ESPN's standard scoring with your league's reception and passing touchdown values.
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap tabular-nums">
                <thead className="text-xs text-slate-400">
                  <tr>
                    <th className="pr-2 text-left font-medium">Wk</th>
                    <th className="pr-2 text-left font-medium">Opp</th>
                    {player.position !== 'K' && player.position !== 'DEF' && <th className="px-1 text-right font-medium">Snap</th>}
                    {columns.map(([label]) => (
                      <th key={label} className="px-1 text-right font-medium">{label}</th>
                    ))}
                    <th className="pl-2 text-right font-medium">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {[...loaded.games].reverse().map((g) => (
                    <tr key={g.week} className="text-slate-300">
                      <td className="py-1.5 pr-2 text-slate-400">{g.week}</td>
                      <td className="py-1.5 pr-2">{g.isAway ? '@' : ''}{g.opponent}</td>
                      {player.position !== 'K' && player.position !== 'DEF' && (
                        <td className="px-1 py-1.5 text-right">{g.snapShare === null ? '–' : `${Math.round(g.snapShare * 100)}%`}</td>
                      )}
                      {columns.map(([label, value]) => (
                        <td key={label} className="px-1 py-1.5 text-right">{value(g)}</td>
                      ))}
                      <td className="py-1.5 pl-2 text-right font-bold text-slate-50">{g.points.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {player.position !== 'DEF' && (
        <section className={box}>
          <h3 className={heading}>Latest news</h3>
          {news === null && <p className="text-slate-400">Loading news...</p>}
          {news === 'error' && <p className="text-amber-300">Couldn't load news from ESPN.</p>}
          {Array.isArray(news) && news.length === 0 && <p className="text-slate-400">No recent news.</p>}
          {Array.isArray(news) && (
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {[...news].sort((a, b) => Number(b.kind === 'note') - Number(a.kind === 'note')).map((n) => (
                <NewsCard key={n.id} item={n} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

const Form: React.FC<{ form: NflPlayerForm['form'] }> = ({ form: f }) => {
  if (!f) return <p className="text-slate-400">Not enough games this season to judge a trend yet.</p>;
  const biggest = Math.max(1, ...f.drivers.map((d) => Math.abs(d.impact)));
  return (
    <>
      <div className="text-xl font-bold text-slate-50 tabular-nums">
        {f.recentAverage.toFixed(1)} points{' '}
        <span className="text-sm font-semibold text-slate-400">
          a game over the last {f.recentGames}, {f.baseAverage.toFixed(1)} before that
        </span>
      </div>
      <p className="text-slate-300">
        {f.trend === 'steady' ? 'Close to their usual level.' : `${f.outlookText} Small sample, so treat it with care.`}
      </p>
      <ul className="mt-3 space-y-2">
        {f.drivers
          .filter((d) => Math.abs(d.impact) >= 0.5)
          .map((d) => (
            <li key={d.key}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-slate-200">{d.label}</span>
                <span className={`font-bold tabular-nums ${d.impact >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {signed(d.impact)}
                </span>
              </div>
              <div className="my-1 h-1.5 rounded bg-slate-800">
                <div
                  className={`h-full rounded ${d.impact >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                  style={{ width: `${(Math.abs(d.impact) / biggest) * 100}%` }}
                />
              </div>
              <div className="text-xs text-slate-400">{d.detail}</div>
            </li>
          ))}
      </ul>
    </>
  );
};
