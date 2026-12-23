import { ArrowLeftRight, GripVertical, RotateCcw, X } from 'lucide-react';
import React, { useState } from 'react';
import type {
  MatchupSimulationResult,
  NormalizedLeagueData,
  NormalizedPlayer,
  PlayoffScheduleReport,
} from '../../../shared/src/types';

export interface StagedRosterSwap {
  addPlayerId: number;
  dropPlayerId: number;
}

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  baseMatchup: MatchupSimulationResult;
  stagedMatchup: MatchupSimulationResult;
  playoffReport: PlayoffScheduleReport;
  swaps: StagedRosterSwap[];
  onDropWaiverOnRoster: (addPlayerId: number, dropPlayerId: number) => void;
  /** Present only when the signed-in user owns this team. */
  onSendSwapToEspn?: (swap: StagedRosterSwap) => void;
  onRemoveSwap: (index: number) => void;
  onResetSwaps: () => void;
  onInspectPlayer: (playerId: number) => void;
}

export const RosterSwapSandbox: React.FC<Props> = ({
  data,
  teamId,
  baseMatchup,
  stagedMatchup,
  playoffReport,
  swaps,
  onDropWaiverOnRoster,
  onSendSwapToEspn,
  onRemoveSwap,
  onResetSwaps,
  onInspectPlayer,
}) => {
  const [dragOverRosterId, setDragOverRosterId] = useState<number | null>(null);
  const team = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const isPoints = data.settings.isPointsLeague;
  const poMap = new Map(playoffReport.nbaTeams.map((t) => [t.proTeamId, t.totalPlayoffGames]));

  const findPlayer = (id: number): NormalizedPlayer | undefined =>
    team.roster.find((p) => p.id === id) ?? data.freeAgents.find((p) => p.id === id);

  const winDelta = Number(((stagedMatchup.winProb - baseMatchup.winProb) * 100).toFixed(1));
  const scoreDelta = Number(
    (stagedMatchup.myProjectedScore - baseMatchup.myProjectedScore).toFixed(1)
  );
  const startsDelta = stagedMatchup.myRemainingStarts - baseMatchup.myRemainingStarts;
  const playoffDelta = swaps.reduce((sum, s) => {
    const addP = findPlayer(s.addPlayerId);
    const dropP = findPlayer(s.dropPlayerId);
    return (
      sum +
      ((addP ? poMap.get(addP.proTeamId) ?? 0 : 0) -
        (dropP ? poMap.get(dropP.proTeamId) ?? 0 : 0))
    );
  }, 0);

  return (
    <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="h-4 w-4 text-orange-400" />
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Drag-and-Drop Roster Swap Sandbox
            </h2>
            <p className="text-xs text-slate-400">
              Drag any Waiver player from the table below directly onto a Roster card to simulate Drop → Add
            </p>
          </div>
        </div>
        {swaps.length > 0 && (
          <button
            onClick={onResetSwaps}
            className="flex items-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-bold text-orange-300 hover:bg-orange-500/25"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset {swaps.length} Swap{swaps.length > 1 ? 's' : ''}
          </button>
        )}
      </div>

      {/* Live Impact Strip when swaps are staged */}
      {swaps.length > 0 && (
        <div className="mb-3 rounded-lg border border-orange-500/35 bg-orange-500/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {swaps.map((s, idx) => {
                const addP = findPlayer(s.addPlayerId);
                const dropP = findPlayer(s.dropPlayerId);
                return (
                  <span
                    key={`${s.addPlayerId}-${s.dropPlayerId}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1 text-xs"
                  >
                    <span className="text-rose-300 line-through">{dropP?.fullName ?? s.dropPlayerId}</span>
                    <span className="text-slate-500">→</span>
                    <span className="font-bold text-emerald-300">{addP?.fullName ?? s.addPlayerId}</span>
                    {onSendSwapToEspn && (
                      <button
                        onClick={() => onSendSwapToEspn(s)}
                        className="min-h-9 rounded bg-orange-500 px-2.5 font-bold text-slate-950"
                      >
                        Do it on ESPN
                      </button>
                    )}
                    <button
                      onClick={() => onRemoveSwap(idx)}
                      className="text-slate-400 hover:text-slate-100"
                      title="Undo swap"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
              <div>
                <span className="text-slate-400">Win Prob: </span>
                <strong className={winDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {Math.round(baseMatchup.winProb * 100)}% → {Math.round(stagedMatchup.winProb * 100)}% (
                  {winDelta >= 0 ? '+' : ''}
                  {winDelta}%)
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Proj: </span>
                <strong className={scoreDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {scoreDelta >= 0 ? '+' : ''}
                  {scoreDelta} {isPoints ? 'FP' : 'Cats'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Starts: </span>
                <strong className="text-sky-300">
                  {startsDelta >= 0 ? '+' : ''}
                  {startsDelta}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Playoff G: </span>
                <strong className={playoffDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {playoffDelta >= 0 ? '+' : ''}
                  {playoffDelta}
                </strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drop Target Roster Cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {team.roster.map((p) => {
          const activeSwap = swaps.find((s) => s.dropPlayerId === p.id);
          const swappedIn = activeSwap ? findPlayer(activeSwap.addPlayerId) : null;
          const isOver = dragOverRosterId === p.id;
          return (
            <div
              key={p.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverRosterId(p.id);
              }}
              onDragLeave={() => setDragOverRosterId((prev) => (prev === p.id ? null : prev))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverRosterId(null);
                const raw = e.dataTransfer.getData('text/courtedge-waiver-id');
                const addId = Number(raw);
                if (addId > 0) {
                  onDropWaiverOnRoster(addId, p.id);
                }
              }}
              className={`rounded-lg border p-2.5 text-xs transition-all ${
                isOver
                  ? 'scale-[1.02] border-orange-400 bg-orange-500/20 ring-2 ring-orange-400/50'
                  : swappedIn
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : 'border-slate-800 bg-[#0E1420] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                  {p.position}
                </span>
                <span className="tabular-nums text-[10px] text-slate-400">
                  {p.blendedFPG.toFixed(1)} FP
                </span>
              </div>
              {swappedIn ? (
                <div className="mt-1.5">
                  <div className="truncate text-[10px] text-rose-300/80 line-through">
                    {p.fullName}
                  </div>
                  <button
                    onClick={() => onInspectPlayer(swappedIn.id)}
                    className="truncate text-left font-bold text-emerald-300 hover:underline"
                  >
                    + {swappedIn.fullName}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => onInspectPlayer(p.id)}
                  className="mt-1.5 block w-full truncate text-left font-semibold text-slate-100 hover:text-orange-300"
                >
                  {p.fullName}
                </button>
              )}
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                <span>{swappedIn ? swappedIn.proTeamAbbrev : p.proTeamAbbrev}</span>
                {isOver ? (
                  <span className="font-bold text-orange-300">Drop to Swap!</span>
                ) : (
                  <span className="flex items-center gap-0.5 text-slate-500">
                    <GripVertical className="h-2.5 w-2.5" /> Drop target
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
