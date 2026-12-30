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
      <div className="ce-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ECF7F1] text-[#1B6B4A]">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[#5B616E]">
                Week {matchup.week} · 1,000-Trial Monte Carlo Simulator
              </div>
              <h2 className="text-lg font-bold text-[#16181D]">
                {myTeam.teamName} <span className="text-[#7A808D]">vs</span>{' '}
                {matchup.oppTeamName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-5 tabular-nums">
            <div className="text-right">
              <div className="text-xs text-[#5B616E]">Current Score</div>
              <div className="text-xl font-bold text-[#16181D]">
                {matchup.myCurrentPts} – {matchup.oppCurrentPts}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-[#5B616E]">Projected Optimal</div>
              <div className="text-xl font-bold text-[#1B6B4A]">
                {matchup.myProjectedPts} – {matchup.oppProjectedPts}
              </div>
            </div>
            <div className="rounded-lg border border-black/[0.09] bg-white px-4 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5B616E]">
                Win Prob
              </div>
              <div
                className={`text-2xl font-extrabold ${
                  winPct >= 55
                    ? 'text-[#1B6B4A]'
                    : winPct >= 45
                      ? 'text-[#9A5B0A]'
                      : 'text-[#C62839]'
                }`}
              >
                {matchup.isBye ? 'BYE' : `${winPct}%`}
              </div>
            </div>
          </div>
        </div>

        {!matchup.isBye && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-[#5B616E] tabular-nums">
              <span>{myTeam.teamName} ({winPct}%)</span>
              <span>{matchup.oppTeamName} ({lossPct}%)</span>
            </div>
            <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE5]">
              <div className="bg-[#1B6B4A]" style={{ width: `${winPct}%` }} />
              <div className="bg-[#C62839]" style={{ width: `${lossPct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Starter-by-Starter Comparison */}
      <div className="ce-card p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
          Optimal Starter-by-Starter Comparison
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-black/[0.08] text-[#5B616E]">
                <th className="py-2">Slot</th>
                <th className="py-2">{myTeam.teamName}</th>
                <th className="py-2 text-right">Proj</th>
                <th className="py-2 pl-4">{matchup.oppTeamName}</th>
                <th className="py-2 text-right">Proj</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {matchup.myLineup.map((slot, idx) => {
                const oppSlot = matchup.oppLineup[idx];
                return (
                  <tr key={`${slot.slot}-${idx}`} className="hover:bg-[#EFECE5]">
                    <td className="py-2">
                      <span className="inline-block w-12 rounded bg-[#EFECE5] px-1.5 py-0.5 text-center font-bold text-[#1B6B4A]">
                        {slot.slot}
                      </span>
                    </td>
                    <td className="py-2 font-semibold text-[#16181D]">
                      <PlayerName player={slot.player} onInspect={onInspectPlayer} />
                    </td>
                    <td className="py-2 text-right font-bold text-[#1B6B4A]">
                      {slot.projectedPts.toFixed(1)}
                    </td>
                    <td className="py-2 pl-4 font-semibold text-[#23262F]">
                      <PlayerName player={oppSlot?.player ?? null} onInspect={onInspectPlayer} />
                    </td>
                    <td className="py-2 text-right font-bold text-[#2557A7]">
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
      <div className="ce-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#1B6B4A]" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
              Questionable / Injury What-If Overrides
            </h3>
          </div>
          {Object.keys(injuryOverrides).length > 0 && (
            <button
              onClick={onClearOverrides}
              className="flex items-center gap-1 rounded bg-[#EFECE5] px-2.5 py-1 text-xs text-[#23262F] hover:bg-[#E5E2D9]"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
        {questionablePlayers.length === 0 ? (
          <p className="text-xs text-[#5B616E]">No injured players in this matchup.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {questionablePlayers.slice(0, 12).map((p) => {
              const cur = injuryOverrides[p.id] ?? 'DEFAULT';
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#F6F5F0] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#16181D]">{p.fullName}</div>
                    <div className="text-[11px] text-[#5B616E]">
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
                              ? 'bg-[#1B6B4A] text-white'
                              : mode === 'OUT'
                                ? 'bg-[#C62839] text-white'
                                : 'bg-[#5B616E] text-white'
                            : 'bg-[#EFECE5] text-[#5B616E]'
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
    <button onClick={() => onInspect(player.id)} className="min-h-9 text-left hover:text-[#1B6B4A]">
      {player.fullName} ({player.team})
    </button>
  ) : (
    <>—</>
  );
