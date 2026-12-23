import { RotateCcw, SlidersHorizontal, Swords } from 'lucide-react';
import React from 'react';
import type {
  NflMatchupSimulation,
  NflNormalizedLeagueData,
  NflNormalizedPlayer,
} from '../../../../shared/src/nfl/nflTypes';
import type { InjuryOverride } from '../../../../shared/src/types';

interface Props {
  data: NflNormalizedLeagueData;
  rosterId: number;
  matchup: NflMatchupSimulation;
  injuryOverrides: Record<string, InjuryOverride>;
  onToggleOverride: (playerId: string, mode: InjuryOverride) => void;
  onClearOverrides: () => void;
  onInspectPlayer: (playerId: string) => void;
}

export const NflMatchupView: React.FC<Props> = ({
  data,
  rosterId,
  matchup,
  injuryOverrides,
  onToggleOverride,
  onClearOverrides,
  onInspectPlayer,
}) => {
  const myTeam = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const oppTeam = data.teams.find((t) => t.rosterId === matchup.oppRosterId);
  const winPct = Math.round(matchup.winProb * 100);
  const lossPct = Math.round(matchup.lossProb * 100);

  const questionablePlayers = [...myTeam.players, ...(oppTeam?.players ?? [])].filter(
    (p) => p.injuryStatus !== 'ACTIVE' && !p.isTaxi
  );

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Week {matchup.week} · 1,000-Trial Monte Carlo Simulator
              </div>
              <h2 className="text-lg font-bold text-slate-100">
                {myTeam.teamName} <span className="text-slate-500">vs</span>{' '}
                {matchup.oppTeamName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-5 tabular-nums">
            <div className="text-right">
              <div className="text-xs text-slate-400">Current Score</div>
              <div className="text-xl font-bold text-slate-100">
                {matchup.myCurrentPts} – {matchup.oppCurrentPts}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">Projected Optimal</div>
              <div className="text-xl font-bold text-emerald-400">
                {matchup.myProjectedPts} – {matchup.oppProjectedPts}
              </div>
            </div>
            <div className="rounded-lg border border-slate-700 bg-[#0B0F17] px-4 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Win Prob
              </div>
              <div
                className={`text-2xl font-extrabold ${
                  winPct >= 55
                    ? 'text-emerald-400'
                    : winPct >= 45
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {matchup.isBye ? 'BYE' : `${winPct}%`}
              </div>
            </div>
          </div>
        </div>

        {!matchup.isBye && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-400 tabular-nums">
              <span>{myTeam.teamName} ({winPct}%)</span>
              <span>{matchup.oppTeamName} ({lossPct}%)</span>
            </div>
            <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="bg-emerald-500" style={{ width: `${winPct}%` }} />
              <div className="bg-rose-500" style={{ width: `${lossPct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Starter-by-Starter Comparison */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
          Optimal Starter-by-Starter Comparison
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2">Slot</th>
                <th className="py-2">{myTeam.teamName}</th>
                <th className="py-2 text-right">Proj</th>
                <th className="py-2 pl-4">{matchup.oppTeamName}</th>
                <th className="py-2 text-right">Proj</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {matchup.myLineup.map((slot, idx) => {
                const oppSlot = matchup.oppLineup[idx];
                return (
                  <tr key={`${slot.slot}-${idx}`} className="hover:bg-slate-800/30">
                    <td className="py-2">
                      <span className="inline-block w-12 rounded bg-slate-800 px-1.5 py-0.5 text-center font-bold text-emerald-300">
                        {slot.slot}
                      </span>
                    </td>
                    <td className="py-2 font-semibold text-slate-100">
                      <PlayerName player={slot.player} onInspect={onInspectPlayer} />
                    </td>
                    <td className="py-2 text-right font-bold text-emerald-300">
                      {slot.projectedPts.toFixed(1)}
                    </td>
                    <td className="py-2 pl-4 font-semibold text-slate-200">
                      <PlayerName player={oppSlot?.player ?? null} onInspect={onInspectPlayer} />
                    </td>
                    <td className="py-2 text-right font-bold text-sky-300">
                      {(oppSlot?.projectedPts ?? 0).toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Injury Overrides */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Questionable / Injury What-If Overrides
            </h3>
          </div>
          {Object.keys(injuryOverrides).length > 0 && (
            <button
              onClick={onClearOverrides}
              className="flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
        {questionablePlayers.length === 0 ? (
          <p className="text-xs text-slate-400">No injured players in this matchup.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {questionablePlayers.slice(0, 12).map((p) => {
              const cur = injuryOverrides[p.id] ?? 'DEFAULT';
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-100">{p.fullName}</div>
                    <div className="text-[11px] text-slate-400">
                      {p.position} · {p.team} · {p.injuryStatus}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {(['IN', 'DEFAULT', 'OUT'] as InjuryOverride[]).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => onToggleOverride(p.id, mode)}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          cur === mode
                            ? mode === 'IN'
                              ? 'bg-emerald-500 text-slate-950'
                              : mode === 'OUT'
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-600 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {mode === 'DEFAULT' ? 'AUTO' : mode}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const PlayerName: React.FC<{ player: NflNormalizedPlayer | null; onInspect: (id: string) => void }> = ({
  player,
  onInspect,
}) =>
  player ? (
    <button onClick={() => onInspect(player.id)} className="min-h-9 text-left hover:text-emerald-300">
      {player.fullName} ({player.team})
    </button>
  ) : (
    <>—</>
  );
