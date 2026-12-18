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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#121824] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-sky-400" />
            <h2 className="text-base font-bold text-slate-100">
              Side-by-Side Player Comparison ({selected.length}/3)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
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
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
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
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-2.5 py-1.5 text-left text-xs hover:border-sky-500/50"
                  >
                    <span>
                      <strong className="text-slate-100">{p.fullName}</strong>{' '}
                      <span className="text-slate-400">
                        {p.position} · {p.proTeamAbbrev}
                      </span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-sky-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {selected.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">
            Add 2–3 players above (or click &quot;Compare&quot; on any player) to compare stats side by side.
          </p>
        ) : (
          <>
            {selected.length >= 2 && (
              <div className="mt-4 h-52 w-full rounded-lg border border-slate-800 bg-[#0E1420] p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="stat" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B0F17',
                        borderColor: '#334155',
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

            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800 bg-[#0E1420]">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="px-3 py-2">Metric</th>
                    {selected.map((p, idx) => (
                      <th key={p.id} className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <span style={{ color: COLORS[idx % COLORS.length] }} className="font-bold">
                            {p.fullName}
                          </span>
                          <button
                            onClick={() => onRemovePlayer(p.id)}
                            className="text-slate-500 hover:text-rose-400"
                            title="Remove"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="text-[10px] font-normal text-slate-400">
                          {p.position} · {p.proTeamAbbrev} · {p.onTeamId === 0 ? 'FA' : 'Rostered'}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {metrics.map((m) => {
                    const vals = selected.map((p) => m.getVal(p));
                    const best = m.reverse ? Math.min(...vals) : Math.max(...vals);
                    return (
                      <tr key={m.label}>
                        <td className="px-3 py-2 font-medium text-slate-300">{m.label}</td>
                        {selected.map((p, idx) => {
                          const v = vals[idx];
                          const isBest = selected.length > 1 && v === best;
                          return (
                            <td
                              key={p.id}
                              className={`px-3 py-2 text-right ${
                                isBest ? 'font-bold text-emerald-400' : 'text-slate-200'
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
