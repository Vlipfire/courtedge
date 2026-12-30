import { GitCompare, Plus, Trash2, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  NormalizedLeagueData,
  NormalizedPlayer,
  PlayoffScheduleReport,
} from '../../../shared/src/types';

interface Props {
  open: boolean;
  playerIds: number[];
  data: NormalizedLeagueData;
  playoffReport: PlayoffScheduleReport;
  onClose: () => void;
  onAddPlayer: (playerId: number) => void;
  onRemovePlayer: (playerId: number) => void;
}

const COLORS = ['#FF6B2C', '#38BDF8', '#10B981'];

export const PlayerCompareModal: React.FC<Props> = ({
  open,
  playerIds,
  data,
  playoffReport,
  onClose,
  onAddPlayer,
  onRemovePlayer,
}) => {
  const [search, setSearch] = useState('');

  const allPlayers = useMemo<NormalizedPlayer[]>(() => {
    const map = new Map<number, NormalizedPlayer>();
    for (const t of data.teams) {
      for (const p of t.roster) map.set(p.id, p);
    }
    for (const p of data.freeAgents) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [data]);

  const selected = useMemo(
    () =>
      playerIds
        .map((id) => allPlayers.find((p) => p.id === id))
        .filter((p): p is NormalizedPlayer => Boolean(p))
        .slice(0, 3),
    [playerIds, allPlayers]
  );

  const searchMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return allPlayers
      .filter(
        (p) =>
          !playerIds.includes(p.id) &&
          (p.fullName.toLowerCase().includes(q) ||
            p.proTeamAbbrev.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [search, allPlayers, playerIds]);

  if (!open) return null;

  const poMap = new Map(playoffReport.nbaTeams.map((t) => [t.proTeamId, t.totalPlayoffGames]));

  const metrics: Array<{
    label: string;
    reverse?: boolean;
    getVal: (p: NormalizedPlayer) => number;
    fmt: (v: number) => string;
  }> = [
    { label: 'Blended FP/G', getVal: (p) => p.blendedFPG, fmt: (v) => v.toFixed(1) },
    { label: 'Season FP/G', getVal: (p) => p.seasonFPG, fmt: (v) => v.toFixed(1) },
    { label: 'Last 15 FP/G', getVal: (p) => p.last15FPG, fmt: (v) => v.toFixed(1) },
    { label: 'Last 7 FP/G', getVal: (p) => p.last7FPG, fmt: (v) => v.toFixed(1) },
    { label: 'PTS', getVal: (p) => p.splits.blended['0'] ?? 0, fmt: (v) => v.toFixed(1) },
    { label: 'REB', getVal: (p) => p.splits.blended['6'] ?? 0, fmt: (v) => v.toFixed(1) },
    { label: 'AST', getVal: (p) => p.splits.blended['3'] ?? 0, fmt: (v) => v.toFixed(1) },
    { label: 'STL (+2)', getVal: (p) => p.splits.blended['2'] ?? 0, fmt: (v) => v.toFixed(2) },
    { label: 'BLK (+1.5)', getVal: (p) => p.splits.blended['1'] ?? 0, fmt: (v) => v.toFixed(2) },
    { label: 'TO (-1)', reverse: true, getVal: (p) => p.splits.blended['11'] ?? 0, fmt: (v) => v.toFixed(1) },
    { label: 'FG%', getVal: (p) => (p.splits.blended['19'] ?? 0) * 100, fmt: (v) => `${v.toFixed(1)}%` },
    { label: 'FT%', getVal: (p) => (p.splits.blended['20'] ?? 0) * 100, fmt: (v) => `${v.toFixed(1)}%` },
    { label: 'MPG', getVal: (p) => p.splits.blended['40'] ?? 0, fmt: (v) => v.toFixed(1) },
    { label: 'Playoff Games', getVal: (p) => poMap.get(p.proTeamId) ?? 0, fmt: (v) => String(v) },
  ];

  const chartData = ['FP/G', 'PTS', 'REB', 'AST', 'MPG'].map((label) => {
    const row: Record<string, any> = { stat: label };
    selected.forEach((p) => {
      row[p.fullName] =
        label === 'FP/G'
          ? Number(p.blendedFPG.toFixed(1))
          : label === 'PTS'
            ? Number((p.splits.blended['0'] ?? 0).toFixed(1))
            : label === 'REB'
              ? Number((p.splits.blended['6'] ?? 0).toFixed(1))
              : label === 'AST'
                ? Number((p.splits.blended['3'] ?? 0).toFixed(1))
                : Number((p.splits.blended['40'] ?? 0).toFixed(1));
    });
    return row;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16181D]/45 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto ce-card p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[#2557A7]" />
            <h2 className="text-base font-bold text-[#16181D]">
              Side-by-Side Player Comparison ({selected.length}/3)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-[#5B616E] hover:bg-[#EFECE5] hover:text-[#16181D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Add Player Search */}
        {selected.length < 3 && (
          <div className="mt-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any rostered or waiver player to add to comparison..."
              className="w-full rounded-lg border border-black/[0.09] bg-white px-3 py-2 text-xs text-[#16181D] focus:border-[#2557A7]/45 focus:outline-none"
            />
            {searchMatches.length > 0 && (
              <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {searchMatches.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      onAddPlayer(p.id);
                      setSearch('');
                    }}
                    className="flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#F6F5F0] px-2.5 py-1.5 text-left text-xs hover:border-[#2557A7]/25"
                  >
                    <span>
                      <strong className="text-[#16181D]">{p.fullName}</strong>{' '}
                      <span className="text-[#5B616E]">
                        {p.position} · {p.proTeamAbbrev}
                      </span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-[#2557A7]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {selected.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#5B616E]">
            Add 2–3 players above (or click &quot;Compare&quot; on any player) to compare stats side by side.
          </p>
        ) : (
          <>
            {selected.length >= 2 && (
              <div className="mt-4 h-52 w-full rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E6DF" />
                    <XAxis dataKey="stat" stroke="#6B7280" fontSize={11} />
                    <YAxis stroke="#6B7280" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5E3DC', color: '#16181D', borderRadius: '12px', boxShadow: '0 8px 24px rgba(15,23,42,0.10)',
                        fontSize: '12px',
                      }}
                    />
                    <Legend />
                    {selected.map((p, idx) => (
                      <Bar
                        key={p.id}
                        dataKey={p.fullName}
                        fill={COLORS[idx % COLORS.length]}
                        radius={[4, 4, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="mt-4 overflow-x-auto rounded-lg border border-black/[0.06] bg-[#F6F5F0]">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-black/[0.08] text-[#5B616E]">
                    <th className="px-3 py-2">Metric</th>
                    {selected.map((p, idx) => (
                      <th key={p.id} className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <span style={{ color: COLORS[idx % COLORS.length] }} className="font-bold">
                            {p.fullName}
                          </span>
                          <button
                            onClick={() => onRemovePlayer(p.id)}
                            className="text-[#5B616E] hover:text-[#C62839]"
                            title="Remove"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="text-[10px] font-normal text-[#5B616E]">
                          {p.position} · {p.proTeamAbbrev} · {p.onTeamId === 0 ? 'FA' : 'Rostered'}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {metrics.map((m) => {
                    const vals = selected.map((p) => m.getVal(p));
                    const best = m.reverse ? Math.min(...vals) : Math.max(...vals);
                    return (
                      <tr key={m.label}>
                        <td className="px-3 py-2 font-medium text-[#3F4552]">{m.label}</td>
                        {selected.map((p, idx) => {
                          const v = vals[idx];
                          const isBest = selected.length > 1 && v === best;
                          return (
                            <td
                              key={p.id}
                              className={`px-3 py-2 text-right ${
                                isBest ? 'font-bold text-[#1B6B4A]' : 'text-[#23262F]'
                              }`}
                            >
                              {m.fmt(v)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
