import { Flame, Minus, Snowflake } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  fetchNews,
  fetchPlayerInsight,
  type NewsItem,
  type PlayerInsight,
} from '../../../shared/src/insights/playerNews';
import type { NormalizedLeagueData, NormalizedPlayer } from '../../../shared/src/types';
import { NewsCard } from './NewsCard';

interface Props {
  player: NormalizedPlayer;
  data: NormalizedLeagueData;
}

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;

/** Mount with key={player.id} so switching players starts fresh. */
export const PlayerInsightPanel: React.FC<Props> = ({ player, data }) => {
  const [insight, setInsight] = useState<PlayerInsight | 'error' | null>(null);
  const [news, setNews] = useState<NewsItem[] | 'error' | null>(null);

  useEffect(() => {
    let stale = false;
    fetchPlayerInsight(data, player).then(
      (r) => !stale && setInsight(r),
      () => !stale && setInsight('error')
    );
    fetchNews([player.id], 15).then(
      (r) => !stale && setNews(r),
      () => !stale && setNews('error')
    );
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.id]);

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-slate-800 bg-[#0E1420] p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-200">What's behind recent form</h3>
        {insight === null && <p className="text-sm text-slate-400">Reading game logs...</p>}
        {insight === 'error' && (
          <p className="text-sm text-amber-300">Couldn't load game logs from ESPN.</p>
        )}
        {insight !== null && insight !== 'error' && <Form insight={insight} />}
      </section>
      <section className="rounded-lg border border-slate-800 bg-[#0E1420] p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-200">Latest news</h3>
        {news === null && <p className="text-sm text-slate-400">Loading news...</p>}
        {news === 'error' && <p className="text-sm text-amber-300">Couldn't load news from ESPN.</p>}
        {Array.isArray(news) &&
          (news.length === 0 ? (
            <p className="text-sm text-slate-400">No recent news.</p>
          ) : (
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {[...news].sort((a, b) => Number(b.kind === 'note') - Number(a.kind === 'note')).map((n) => (
                <NewsCard key={n.id} item={n} />
              ))}
            </div>
          ))}
      </section>
    </div>
  );
};

const Form: React.FC<{ insight: PlayerInsight }> = ({ insight }) => {
  const { streak: s, missingTeammates } = insight;
  const biggest = Math.max(1, ...(s?.drivers ?? []).map((d) => Math.abs(d.impact)));
  const Icon = s?.trend === 'hot' ? Flame : s?.trend === 'cold' ? Snowflake : Minus;
  const teammates = missingTeammates.length > 0 && (
        <div className="rounded-lg bg-[#121824] p-3">
          <h4 className="font-semibold text-slate-200">Teammates out</h4>
          <ul className="mt-1 space-y-1.5">
            {missingTeammates.map((m) => (
              <li key={m.id} className="text-slate-300">
                {m.name} <span className="text-slate-400">({m.minutesPerGame.toFixed(0)} min per game)</span>
                {m.split && (
                  <div className="text-xs text-slate-400 tabular-nums">
                    {m.split.withoutAverage.toFixed(1)} FP in {m.split.withoutGames} games without them,{' '}
                    {m.split.withAverage.toFixed(1)} in {m.split.withGames} with
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      );
  return (
    <div className="space-y-4 text-sm">
      {!s ? (
        <>
          <p className="text-slate-400">Not enough games this season to judge a trend yet.</p>
          {teammates}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Icon
              className={`h-7 w-7 shrink-0 ${s.trend === 'hot' ? 'text-orange-400' : s.trend === 'cold' ? 'text-sky-400' : 'text-slate-500'}`}
            />
            <div>
              <div className="text-xl font-bold text-slate-50 tabular-nums">
                {s.recentAverage.toFixed(1)} FP{' '}
                <span className="text-sm font-semibold text-slate-400">
                  last {s.recentGames} games, {s.baseAverage.toFixed(1)} before that
                </span>
              </div>
              <p className="text-slate-300">
                {s.trend === 'steady' ? 'Close to their usual level.' : s.outlookText}
                {s.trend !== 'steady' && s.recentGames <= 4 && ' Small sample, so treat it with care.'}
              </p>
            </div>
          </div>
          {teammates}
          <ul className="space-y-2">
            {s.drivers
              .filter((d) => Math.abs(d.impact) >= 0.5)
              .map((d) => (
                <li key={d.key}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-slate-200">{d.label}</span>
                    <span
                      className={`font-bold tabular-nums ${d.impact >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}
                    >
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
      )}
    </div>
  );
};
