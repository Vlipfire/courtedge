import { RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchNews, fetchPlayerInsight, type NewsItem } from '../../../shared/src/insights/playerNews';
import type { StreakReport } from '../../../shared/src/insights/streak';
import type { NormalizedLeagueData, NormalizedPlayer } from '../../../shared/src/types';
import { NewsCard } from './NewsCard';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  watchlistIds: number[];
  onInspectPlayer: (playerId: number) => void;
}

const MAX_PLAYERS = 25;

export const NewsView: React.FC<Props> = ({ data, teamId, watchlistIds, onInspectPlayer }) => {
  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [streaks, setStreaks] = useState<Record<number, StreakReport | null>>({});

  const players = useMemo(() => {
    const roster = data.teams.find((t) => t.id === teamId)?.roster ?? [];
    const rostered = new Set(roster.map((p) => p.id));
    const everyone = [...data.teams.flatMap((t) => t.roster), ...data.freeAgents];
    const watched = everyone.filter((p) => watchlistIds.includes(p.id) && !rostered.has(p.id));
    return [...roster, ...watched].slice(0, MAX_PLAYERS);
  }, [data, teamId, watchlistIds]);
  const ids = players.map((p) => p.id).join(',');

  const load = useCallback(() => {
    setFailed(false);
    fetchNews(ids.split(',').filter(Boolean).map(Number), 80).then(setNews, () => setFailed(true));
  }, [ids]);

  useEffect(load, [load]);

  // One player at a time: two requests each, reused for ten minutes.
  useEffect(() => {
    let stale = false;
    void (async () => {
      for (const p of players) {
        if (stale) return;
        const streak = await fetchPlayerInsight(data, p).then((r) => r.streak, () => null);
        if (!stale) setStreaks((prev) => ({ ...prev, [p.id]: streak }));
      }
    })();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const names = new Map(players.map((p) => [p.id, p]));
  const visible = (news ?? []).filter((n) => names.has(n.playerId) && (showArticles || n.kind === 'note'));
  const movers = players
    .map((p) => ({ p, s: streaks[p.id] }))
    .filter((x): x is { p: NormalizedPlayer; s: StreakReport } => Boolean(x.s) && x.s?.trend !== 'steady')
    .sort((a, b) => b.s.change - a.s.change);
  const checked = players.filter((p) => p.id in streaks).length;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className="self-start rounded-xl border border-slate-800 bg-[#121824] p-4">
        <h2 className="text-base font-bold text-slate-100">Hot and cold</h2>
        <p className="mb-2 text-sm text-slate-400">
          {checked < players.length
            ? `Reading game logs, ${checked} of ${players.length}...`
            : 'Tap a player to see why.'}
        </p>
        <ul className="divide-y divide-slate-800">
          {movers.map(({ p, s }) => {
            const main = s.drivers.find((d) => Math.sign(d.impact) === Math.sign(s.change));
            return (
              <li key={p.id}>
                <button
                  onClick={() => onInspectPlayer(p.id)}
                  className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                >
                  <span
                    className={`w-14 shrink-0 text-lg font-bold tabular-nums ${s.trend === 'hot' ? 'text-emerald-300' : 'text-rose-300'}`}
                  >
                    {s.change >= 0 ? '+' : '−'}
                    {Math.abs(s.change).toFixed(0)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-slate-100">{p.fullName}</span>
                    <span className="block truncate text-xs text-slate-400">
                      {s.recentAverage.toFixed(1)} FP last {s.recentGames}
                      {main && ` · ${main.label}: ${main.detail}`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {checked === players.length && movers.length === 0 && (
          <p className="text-sm text-slate-400">Everyone is close to their usual level.</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-base font-bold text-slate-100">Your players' news</h2>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={showArticles}
              onChange={(e) => setShowArticles(e.target.checked)}
              className="h-5 w-5"
            />
            Include articles
          </label>
        </div>
        {failed && (
          <button onClick={load} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-amber-300">
            <RefreshCw className="h-4 w-4" /> Couldn't load news. Try again
          </button>
        )}
        {!news && !failed && <p className="text-sm text-slate-400">Loading news...</p>}
        {news && visible.length === 0 && <p className="text-sm text-slate-400">No recent news.</p>}
        <div className="space-y-3">
          {visible.map((n) => (
            <NewsCard
              key={n.id}
              item={n}
              playerName={names.get(n.playerId)?.fullName}
              onOpenPlayer={() => onInspectPlayer(n.playerId)}
            />
          ))}
        </div>
      </section>
    </div>
  );
};
