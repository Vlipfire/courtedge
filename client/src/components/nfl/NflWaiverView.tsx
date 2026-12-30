import { ArrowLeftRight, GripVertical, RotateCcw, Sparkles, X } from 'lucide-react';
import React, { useState } from 'react';
import type {
  NflNormalizedLeagueData,
  NflWaiverReport,
} from '../../../../shared/src/nfl/nflTypes';

interface Props {
  data: NflNormalizedLeagueData;
  rosterId: number;
  waiver: NflWaiverReport;
  defaultLens: 'DYNASTY' | 'REDRAFT';
  onInspectPlayer: (playerId: string) => void;
}

export const NflWaiverView: React.FC<Props> = ({
  data,
  rosterId,
  waiver,
  defaultLens,
  onInspectPlayer,
}) => {
  const [mode, setMode] = useState<'DYNASTY' | 'REDRAFT'>(defaultLens);
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [swaps, setSwaps] = useState<Array<{ addId: string; dropId: string }>>([]);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const team = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const findP = (id: string) =>
    team.players.find((p) => p.id === id) ?? data.freeAgents.find((p) => p.id === id);

  const dynastyDelta = swaps.reduce((s, sw) => {
    const a = findP(sw.addId);
    const d = findP(sw.dropId);
    return s + ((a?.dynastyValue ?? 0) - (d?.dynastyValue ?? 0));
  }, 0);
  const winNowDelta = Number(
    swaps
      .reduce((s, sw) => {
        const a = findP(sw.addId);
        const d = findP(sw.dropId);
        return s + ((a?.weeklyProjPts ?? 0) - (d?.weeklyProjPts ?? 0));
      }, 0)
      .toFixed(1)
  );

  const list = (mode === 'DYNASTY' ? waiver.dynastyStashes : waiver.winNowAdds).filter(
    (t) => posFilter === 'ALL' || t.player.position === posFilter
  );

  return (
    <div className="space-y-4">
      {/* NFL Drag-and-Drop Roster Swap Sandbox */}
      <div className="ce-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-[#1B6B4A]" />
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
                NFL Drag-and-Drop Waiver Swap Sandbox
              </h2>
              <p className="text-xs text-[#5B616E]">
                Drag any Waiver/Stash row below onto a roster card to test Dynasty &amp; Win-Now impact
              </p>
            </div>
          </div>
          {swaps.length > 0 && (
            <button
              onClick={() => setSwaps([])}
              className="flex items-center gap-1 rounded-lg border border-[#1B6B4A]/25 bg-[#ECF7F1] px-2.5 py-1 text-xs font-bold text-[#1B6B4A]"
            >
              <RotateCcw className="h-3 w-3" /> Reset ({swaps.length})
            </button>
          )}
        </div>

        {swaps.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1B6B4A]/25 bg-[#ECF7F1] px-3 py-2 text-xs tabular-nums">
            <div className="flex flex-wrap gap-1.5">
              {swaps.map((sw, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 rounded bg-[#F6F5F0] px-2 py-0.5"
                >
                  <span className="text-[#C62839] line-through">{findP(sw.dropId)?.fullName}</span>
                  <span>→</span>
                  <span className="font-bold text-[#1B6B4A]">{findP(sw.addId)?.fullName}</span>
                  <button onClick={() => setSwaps((p) => p.filter((_, i) => i !== idx))}>
                    <X className="h-3 w-3 text-[#5B616E]" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-4">
              <span>
                Dynasty Δ:{' '}
                <strong className={dynastyDelta >= 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'}>
                  {dynastyDelta >= 0 ? '+' : ''}
                  {dynastyDelta.toLocaleString()}
                </strong>
              </span>
              <span>
                Win-Now Δ:{' '}
                <strong className={winNowDelta >= 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'}>
                  {winNowDelta >= 0 ? '+' : ''}
                  {winNowDelta} pts/wk
                </strong>
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {[...team.players]
            .sort((a, b) => a.dynastyValue - b.dynastyValue)
            .slice(0, 12)
            .map((p) => {
              const sw = swaps.find((x) => x.dropId === p.id);
              const added = sw ? findP(sw.addId) : null;
              const isOver = dragOverId === p.id;
              return (
                <div
                  key={p.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverId(p.id);
                  }}
                  onDragLeave={() => setDragOverId((c) => (c === p.id ? null : c))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    const addId = e.dataTransfer.getData('text/gridiron-waiver-id');
                    if (addId) {
                      setSwaps((prev) => [
                        ...prev.filter((x) => x.dropId !== p.id && x.addId !== addId),
                        { addId, dropId: p.id },
                      ]);
                    }
                  }}
                  className={`rounded-lg border p-2 text-xs transition-all ${
                    isOver
                      ? 'border-[#1B6B4A]/45 bg-[#ECF7F1] ring-2 ring-[#1B6B4A]/25'
                      : added
                        ? 'border-[#1B6B4A]/25 bg-[#ECF7F1]'
                        : 'border-black/[0.08] bg-[#F6F5F0]'
                  }`}
                >
                  <div className="flex justify-between text-[10px] text-[#5B616E]">
                    <span className="font-bold text-[#3F4552]">{p.position}</span>
                    <span>{p.dynastyValue.toLocaleString()}</span>
                  </div>
                  <button
                    onClick={() => onInspectPlayer(added ? added.id : p.id)}
                    className="mt-1 block w-full truncate text-left font-semibold text-[#16181D] hover:text-[#1B6B4A]"
                  >
                    {added ? `+ ${added.fullName}` : p.fullName}
                  </button>
                  <div className="text-[10px] text-[#7A808D]">
                    {p.isTaxi ? 'TAXI' : p.team} · {p.age ?? '?'}y
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      <div className="ce-card p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#1B6B4A]" />
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
                Waiver Wire, Dynasty Stashes &amp; FAAB Bid Advisor
              </h2>
              <p className="text-xs text-[#5B616E] tabular-nums">
                Your Remaining FAAB:{' '}
                <strong className="text-[#1B6B4A]">${waiver.faabRemaining}</strong> / ${waiver.faabBudget}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() => setMode('DYNASTY')}
              className={`rounded-lg px-3 py-1.5 font-bold ${
                mode === 'DYNASTY'
                  ? 'bg-[#1B6B4A] text-white'
                  : 'bg-[#EFECE5] text-[#3F4552]'
              }`}
            >
              Dynasty Stashes
            </button>
            <button
              onClick={() => setMode('REDRAFT')}
              className={`rounded-lg px-3 py-1.5 font-bold ${
                mode === 'REDRAFT'
                  ? 'bg-[#A16207] text-white'
                  : 'bg-[#EFECE5] text-[#3F4552]'
              }`}
            >
              Win-Now / Redraft
            </button>
            <div className="ml-2 flex gap-1">
              {['ALL', 'QB', 'RB', 'WR', 'TE'].map((pos) => (
                <button
                  key={pos}
                  onClick={() => setPosFilter(pos)}
                  className={`rounded px-2 py-1 font-semibold ${
                    posFilter === pos
                      ? 'bg-[#16181D] text-white'
                      : 'bg-[#EFECE5] text-[#3F4552]'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-black/[0.08] text-[#5B616E]">
                <th className="py-2 pr-2">Player</th>
                <th className="py-2 pr-2">Pos / NFL</th>
                <th className="py-2 pr-2 text-right">Age</th>
                <th className="py-2 pr-2">Tag</th>
                <th className="py-2 pr-2 text-right">Dynasty Val</th>
                <th className="py-2 pr-2 text-right">PPG</th>
                <th className="py-2 pr-2 text-right">Proj Pts</th>
                <th className="py-2 text-right">Rec. FAAB Bid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {list.map((t) => (
                <tr
                  key={t.player.id}
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData('text/gridiron-waiver-id', t.player.id)
                  }
                  className="cursor-grab hover:bg-[#EFECE5] active:cursor-grabbing"
                >
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-1.5">
                      <GripVertical className="h-3.5 w-3.5 text-[#8A909E]" />
                      <button
                        onClick={() => onInspectPlayer(t.player.id)}
                        className="font-semibold text-[#16181D] hover:text-[#1B6B4A]"
                      >
                        {t.player.fullName}
                      </button>
                    </div>
                    <div className="text-[11px] text-[#5B616E]">{t.reason}</div>
                  </td>
                  <td className="py-2.5 pr-2 text-[#5B616E]">
                    {t.player.position} · {t.player.team}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-[#3F4552]">
                    {t.player.age ?? '—'}
                  </td>
                  <td className="py-2.5 pr-2">
                    <span className="rounded bg-[#ECF7F1] px-2 py-0.5 text-[10px] font-bold text-[#1B6B4A]">
                      {t.tag.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 pr-2 text-right font-semibold text-[#23262F]">
                    {t.player.dynastyValue.toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-[#5B616E]">
                    {t.player.gamesPlayed > 0 ? t.player.seasonPpg.toFixed(1) : '—'}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-[#3F4552]">
                    {t.player.weeklyProjPts.toFixed(1)}
                  </td>
                  <td className="py-2.5 text-right font-bold text-[#1B6B4A]">
                    ${t.recommendedFaabDollars}{' '}
                    <span className="text-[10px] font-normal text-[#5B616E]">
                      ({t.recommendedFaabPct}%)
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
