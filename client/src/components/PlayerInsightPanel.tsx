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
      <section className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-4">
        <h3 className="mb-3 text-sm font-bold text-[#23262F]">What's behind recent form</h3>
        {insight === null && <p className="text-sm text-[#5B616E]">Reading game logs...</p>}
        {insight === 'error' && (
          <p className="text-sm text-[#9A5B0A]">Couldn't load game logs from ESPN.</p>
        )}
        {insight !== null && insight !== 'error' && <Form insight={insight} />}
      </section>
      <section className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-4">
        <h3 className="mb-3 text-sm font-bold text-[#23262F]">Latest news</h3>
        {news === null && <p className="text-sm text-[#5B616E]">Loading news...</p>}
        {news === 'error' && <p className="text-sm text-[#9A5B0A]">Couldn't load news from ESPN.</p>}
        {Array.isArray(news) &&
          (news.length === 0 ? (
            <p className="text-sm text-[#5B616E]">No recent news.</p>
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
        <div className="rounded-lg bg-white p-3">
          <h4 className="font-semibold text-[#23262F]">Teammates out</h4>
          <ul className="mt-1 space-y-1.5">
            {missingTeammates.map((m) => (
              <li key={m.id} className="text-[#3F4552]">
                {m.name} <span className="text-[#5B616E]">({m.minutesPerGame.toFixed(0)} min per game)</span>
                {m.split && (
                  <div className="text-xs text-[#5B616E] tabular-nums">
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
          <p className="text-[#5B616E]">Not enough games this season to judge a trend yet.</p>
          {teammates}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Icon
              className={`h-7 w-7 shrink-0 ${s.trend === 'hot' ? 'text-[#B3401D]' : s.trend === 'cold' ? 'text-[#2557A7]' : 'text-[#5B616E]'}`}
            />
            <div>
              <div className="text-xl font-bold text-[#16181D] tabular-nums">
                {s.recentAverage.toFixed(1)} FP{' '}
                <span className="text-sm font-semibold text-[#5B616E]">
                  last {s.recentGames} games, {s.baseAverage.toFixed(1)} before that
                </span>
              </div>
              <p className="text-[#3F4552]">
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
                    <span className="font-semibold text-[#23262F]">{d.label}</span>
                    <span
                      className={`font-bold tabular-nums ${d.impact >= 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'}`}
                    >
                      {signed(d.impact)}
                    </span>
                  </div>
                  <div className="my-1 h-1.5 rounded bg-[#EFECE5]">
                    <div
                      className={`h-full rounded ${d.impact >= 0 ? 'bg-[#1B6B4A]' : 'bg-[#C62839]'}`}
                      style={{ width: `${(Math.abs(d.impact) / biggest) * 100}%` }}
                    />
                  </div>
                  <div className="text-xs text-[#5B616E]">{d.detail}</div>
                </li>
              ))}
          </ul>
        </>
      )}
    </div>
  );
};
