import { RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { NewsItem } from '../../../../shared/src/insights/playerNews';
import {
  fetchNflForm,
  fetchNflNews,
  fetchNflStatuses,
  type NflFormReport,
  type NflPlayerStatus,
} from '../../../../shared/src/nfl/nflScouting';
import type { NflNormalizedLeagueData, NflNormalizedPlayer } from '../../../../shared/src/nfl/nflTypes';
import { NewsCard } from '../NewsCard';

interface Props {
  data: NflNormalizedLeagueData;
  rosterId: number;
  onInspectPlayer: (playerId: string) => void;
}

const PARALLEL = 4;

export function statusLabel(status: string): string {
  const s = status.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const NflNewsView: React.FC<Props> = ({ data, rosterId, onInspectPlayer }) => {
  const [news, setNews] = useState<{ item: NewsItem; player: NflNormalizedPlayer }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [forms, setForms] = useState<Record<string, NflFormReport | null>>({});
  const [formErrors, setFormErrors] = useState(0);
  const [statuses, setStatuses] = useState<Record<string, NflPlayerStatus> | 'error' | null>(null);

  // Starters first, so their results appear first.
  const players = useMemo(
    () =>
      [...(data.teams.find((t) => t.rosterId === rosterId)?.players ?? [])].sort(
        (a, b) => Number(b.isStarter) - Number(a.isStarter) || b.seasonPpg - a.seasonPpg
      ),
    [data, rosterId]
  );
  const ids = players.map((p) => p.id).join(',');

  const load = useCallback(() => {
    setFailed(false);
    fetchNflNews(data, players, 100).then(
      ({ items, byEspnId }) =>
        setNews(
          items.flatMap((item) => {
            const player = byEspnId.get(item.playerId);
            return player ? [{ item, player }] : [];
          })
        ),
      () => setFailed(true)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  useEffect(load, [load]);

  useEffect(() => {
    let stale = false;
    fetchNflStatuses(data, players).then(
      (r) => !stale && setStatuses(r),
      () => !stale && setStatuses('error')
    );
    const queue = [...players];
    const worker = async () => {
      for (let p = queue.shift(); p && !stale; p = queue.shift()) {
        const id = p.id;
        try {
          const form = (await fetchNflForm(data, p))?.form ?? null;
          if (!stale) setForms((prev) => ({ ...prev, [id]: form }));
        } catch {
          if (!stale) {
            setForms((prev) => ({ ...prev, [id]: null }));
            setFormErrors((n) => n + 1);
          }
        }
      }
    };
    for (let i = 0; i < PARALLEL; i++) void worker();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const checked = players.filter((p) => p.id in forms).length;
  const movers = players
    .flatMap((p) => {
      const f = forms[p.id];
      return f && f.trend !== 'steady' ? [{ p, f }] : [];
    })
    .sort((a, b) => b.f.change - a.f.change);
  const hurt =
    statuses && statuses !== 'error'
      ? players.flatMap((p) => {
          const s = statuses[p.id]?.injuryStatus ?? 'ACTIVE';
          return s === 'ACTIVE' ? [] : [{ p, s }];
        })
      : [];
  const visible = (news ?? []).filter((n) => showArticles || n.item.kind === 'note').slice(0, 60);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-4 self-start">
        <section className="ce-card p-4">
          <h2 className="text-base font-bold text-[#16181D]">Injury report</h2>
          {statuses === null && <p className="text-sm text-[#5B616E]">Checking with ESPN...</p>}
          {statuses === 'error' && <p className="text-sm text-[#9A5B0A]">Couldn't load injury status from ESPN.</p>}
          {statuses && statuses !== 'error' && hurt.length === 0 && (
            <p className="text-sm text-[#5B616E]">Nobody on your team is listed as injured.</p>
          )}
          <ul className="divide-y divide-black/[0.06]">
            {hurt.map(({ p, s }) => (
              <li key={p.id}>
                <button
                  onClick={() => onInspectPlayer(p.id)}
                  className="flex min-h-11 w-full items-center gap-3 py-1.5 text-left text-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-semibold text-[#16181D]">
                    {p.fullName}
                    {p.isStarter && <span className="ml-2 text-xs font-medium text-[#5B616E]">Starter</span>}
                  </span>
                  <span className={s === 'QUESTIONABLE' ? 'text-[#9A5B0A]' : 'text-[#C62839]'}>{statusLabel(s)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="ce-card p-4">
          <h2 className="text-base font-bold text-[#16181D]">Hot and cold</h2>
          <p className="mb-2 text-sm text-[#5B616E]">
            {checked < players.length
              ? `Reading game logs, ${checked} of ${players.length}...`
              : formErrors > 0
                ? `Couldn't load ${formErrors} of ${players.length} game logs.`
                : 'Tap a player for the full scouting report.'}
          </p>
          <ul className="divide-y divide-black/[0.06]">
            {movers.map(({ p, f }) => {
              const main = f.drivers.find((d) => Math.sign(d.impact) === Math.sign(f.change));
              return (
                <li key={p.id}>
                  <button
                    onClick={() => onInspectPlayer(p.id)}
                    className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                  >
                    <span
                      className={`w-12 shrink-0 text-lg font-bold tabular-nums ${f.trend === 'hot' ? 'text-[#1B6B4A]' : 'text-[#C62839]'}`}
                    >
                      {f.change >= 0 ? '+' : '−'}
                      {Math.abs(f.change).toFixed(0)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-[#16181D]">
                        {p.fullName} <span className="text-xs font-medium text-[#5B616E]">{p.position} · {p.team}</span>
                      </span>
                      <span className="block text-xs text-[#5B616E]">
                        {f.recentAverage.toFixed(1)} points a game, last {f.recentGames}
                        {main && ` · ${main.label}: ${main.detail}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {checked === players.length && movers.length === 0 && formErrors === 0 && (
            <p className="text-sm text-[#5B616E]">Everyone is close to their usual level.</p>
          )}
        </section>
      </div>

      <section className="ce-card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-base font-bold text-[#16181D]">Your players' news</h2>
          <label className="flex min-h-11 items-center gap-2 text-sm text-[#3F4552]">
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
          <button onClick={load} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-[#9A5B0A]">
            <RefreshCw className="h-4 w-4" /> Couldn't load news. Try again
          </button>
        )}
        {!news && !failed && <p className="text-sm text-[#5B616E]">Loading news...</p>}
        {news && visible.length === 0 && <p className="text-sm text-[#5B616E]">No recent news.</p>}
        <div className="space-y-3">
          {visible.map(({ item, player }) => (
            <NewsCard
              key={item.id}
              item={item}
              playerName={player.fullName}
              onOpenPlayer={() => onInspectPlayer(player.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
};
