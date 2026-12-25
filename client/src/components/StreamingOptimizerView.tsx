import {
  CalendarDays,
  GitCompare,
  GripVertical,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type {
  MatchupSimulationResult,
  NormalizedLeagueData,
  PlayoffScheduleReport,
  StreamingPlanResult,
} from '../../../shared/src/types';
import {
  RosterSwapSandbox,
  type StagedRosterSwap,
} from './RosterSwapSandbox';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  streaming: StreamingPlanResult;
  hideInjured: boolean;
  onHideInjuredChange: (hide: boolean) => void;
  baseMatchup: MatchupSimulationResult;
  stagedMatchup: MatchupSimulationResult;
  playoffReport: PlayoffScheduleReport;
  swaps: StagedRosterSwap[];
  watchlistIds: number[];
  comparePlayerIds: number[];
  searchingEspn: boolean;
  onDropWaiverOnRoster: (addPlayerId: number, dropPlayerId: number) => void;
  onSendSwapToEspn?: (swap: StagedRosterSwap) => void;
  onRemoveSwap: (index: number) => void;
  onResetSwaps: () => void;
  onSearchEspnFreeAgents: (query: string) => void;
  onToggleWatchlist: (playerId: number) => void;
  onToggleCompare: (playerId: number) => void;
  onInspectPlayer: (playerId: number) => void;
  onSimulateAdd: (playerId: number) => void;
}

type SortKey =
  | 'edge'
  | 'extraStarts'
  | 'blended'
  | 'season'
  | 'last7'
  | 'last15'
  | 'impact'
  | 'trend'
  | 'owned'
  | 'playoff';

export const StreamingOptimizerView: React.FC<Props> = ({
  data,
  teamId,
  streaming,
  hideInjured,
  onHideInjuredChange,
  baseMatchup,
  stagedMatchup,
  playoffReport,
  swaps,
  watchlistIds,
  comparePlayerIds,
  searchingEspn,
  onDropWaiverOnRoster,
  onSendSwapToEspn,
  onRemoveSwap,
  onResetSwaps,
  onSearchEspnFreeAgents,
  onToggleWatchlist,
  onToggleCompare,
  onInspectPlayer,
  onSimulateAdd,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [nbaTeamFilter, setNbaTeamFilter] = useState<string>('ALL');
  const [onlyUsable, setOnlyUsable] = useState<boolean>(false);
  const [onlyOffNight, setOnlyOffNight] = useState<boolean>(false);
  const [onlyWatchlist, setOnlyWatchlist] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortKey>('edge');
  const [swapPickerFaId, setSwapPickerFaId] = useState<number | null>(null);

  const team = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const isPoints = data.settings.isPointsLeague;
  const unit = isPoints ? 'FP' : 'Z';
  const poMap = useMemo(
    () => new Map(playoffReport.nbaTeams.map((t) => [t.proTeamId, t.totalPlayoffGames])),
    [playoffReport]
  );

  const nbaTeamsAvailable = useMemo(
    () =>
      Array.from(
        new Set(streaming.rankedFreeAgents.map((c) => c.player.proTeamAbbrev))
      ).sort(),
    [streaming.rankedFreeAgents]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = streaming.rankedFreeAgents.filter((c) => {
      if (onlyUsable && c.usableStartsAdded === 0) return false;
      if (onlyOffNight && c.offNightGames === 0) return false;
      if (onlyWatchlist && !watchlistIds.includes(c.player.id)) return false;
      if (posFilter !== 'ALL' && c.player.position !== posFilter) return false;
      if (nbaTeamFilter !== 'ALL' && c.player.proTeamAbbrev !== nbaTeamFilter)
        return false;
      if (
        q &&
        !c.player.fullName.toLowerCase().includes(q) &&
        !c.player.proTeamAbbrev.toLowerCase().includes(q) &&
        !c.player.position.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'extraStarts':
          return b.extraStartsAdded - a.extraStartsAdded || b.projectedWeeklyImpact - a.projectedWeeklyImpact;
        case 'blended':
          return b.player.blendedFPG - a.player.blendedFPG;
        case 'season':
          return b.player.seasonFPG - a.player.seasonFPG;
        case 'last7':
          return b.player.last7FPG - a.player.last7FPG;
        case 'last15':
          return b.player.last15FPG - a.player.last15FPG;
        case 'impact':
          return b.projectedWeeklyImpact - a.projectedWeeklyImpact;
        case 'trend':
          return b.player.trendDelta - a.player.trendDelta;
        case 'owned':
          return b.player.percentOwned - a.player.percentOwned;
        case 'playoff':
          return (poMap.get(b.player.proTeamId) ?? 0) - (poMap.get(a.player.proTeamId) ?? 0);
        default:
          return b.edgeScore - a.edgeScore;
      }
    });
  }, [
    streaming.rankedFreeAgents,
    searchQuery,
    posFilter,
    nbaTeamFilter,
    onlyUsable,
    onlyOffNight,
    onlyWatchlist,
    watchlistIds,
    sortBy,
    poMap,
  ]);

  return (
    <div className="space-y-5">
      {/* Interactive Drag-and-Drop Roster Swap Sandbox */}
      <RosterSwapSandbox
        data={data}
        teamId={teamId}
        baseMatchup={baseMatchup}
        stagedMatchup={stagedMatchup}
        playoffReport={playoffReport}
        swaps={swaps}
        onDropWaiverOnRoster={onDropWaiverOnRoster}
        onSendSwapToEspn={onSendSwapToEspn}
        onRemoveSwap={onRemoveSwap}
        onResetSwaps={onResetSwaps}
        onInspectPlayer={onInspectPlayer}
      />

      {/* Open Roster Slot Heatmap */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-orange-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Your Open Active Slots — Remaining Week {data.currentMatchupPeriod}
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Green = Open starting spots · Orange pill = Off-night NBA slate (≤8 games)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {streaming.thisWeekDays.map((d) => (
            <div
              key={d.scoringPeriodId}
              className={`rounded-lg border p-3 ${
                d.openSlotCount > 0
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : 'border-slate-800 bg-[#0E1420]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                <span>{d.label}</span>
                {d.isOffNight && (
                  <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] text-orange-300">
                    OFF
                  </span>
                )}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                {d.nbaGamesCount} NBA games
              </div>
              <div className="mt-2 tabular-nums text-lg font-bold text-slate-100">
                {d.openSlotCount}{' '}
                <span className="text-xs font-normal text-slate-400">open</span>
              </div>
              <div className="mt-1 truncate text-[10px] text-emerald-300">
                {d.openSlotLabels.length > 0 ? d.openSlotLabels.join(', ') : 'Full slate'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Optimal Stream Plans + Drop Candidates */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-7">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <Sparkles className="h-4 w-4 text-orange-400" />
            Recommended Stream Plans
          </h3>
          {streaming.bestPlans.length === 0 ? (
            <p className="text-xs text-slate-400">
              No remaining acquisitions available or no open streaming slots left this week.
            </p>
          ) : (
            <div className="space-y-3">
              {streaming.bestPlans.map((plan) => (
                <div
                  key={plan.label}
                  className="rounded-lg border border-slate-800 bg-[#0E1420] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-orange-300">
                      {plan.label} ({plan.addsUsed} add{plan.addsUsed > 1 ? 's' : ''})
                    </span>
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <span className="font-bold text-emerald-400">
                        +{plan.totalProjectedImpact} {unit}
                      </span>
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                        {plan.projectedWinProbSwing >= 0 ? '+' : ''}
                        {plan.projectedWinProbSwing}% Win Prob
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 text-sm font-semibold text-slate-100">
                    Add:{' '}
                    {plan.players
                      .map(
                        (p) =>
                          `${p.player.fullName} (${p.player.proTeamAbbrev}: ${p.usableDateLabels.join(', ') || p.gameDateLabels.join(', ')})`
                      )
                      .join(' → ')}
                  </div>
                  {plan.dropCandidate && (
                    <div className="mt-1 text-xs text-slate-400">
                      Suggested Drop:{' '}
                      <strong className="text-rose-300">{plan.dropCandidate.fullName}</strong> ·{' '}
                      {plan.totalExtraStarts} extra start{plan.totalExtraStarts === 1 ? '' : 's'}
                      {plan.totalUpgradeStarts > 0
                        ? ` + ${plan.totalUpgradeStarts} starter upgrade${plan.totalUpgradeStarts === 1 ? '' : 's'}`
                        : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <Trash2 className="h-4 w-4 text-rose-400" />
            Best Drop Candidates
          </h3>
          <div className="space-y-2">
            {streaming.dropCandidates.map((d) => (
              <div
                key={d.player.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-xs"
              >
                <div>
                  <button
                    onClick={() => onInspectPlayer(d.player.id)}
                    className="font-semibold text-slate-100 hover:text-orange-300"
                  >
                    {d.player.fullName}{' '}
                    <span className="text-slate-400">({d.player.proTeamAbbrev})</span>
                  </button>
                  <div className="text-[11px] text-slate-400">{d.reason}</div>
                </div>
                <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                  DROP
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Full Searchable, Draggable Waiver Wire Table */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Schedule-Aware Waiver Wire ({filtered.length} shown · Drag any row onto your roster above)
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search player, NBA team, pos..."
                className="w-56 rounded-lg border border-slate-700 bg-[#0B0F17] py-1.5 pl-8 pr-3 text-xs text-slate-100 focus:border-orange-500 focus:outline-none"
              />
            </div>
            {searchQuery.trim().length >= 2 && (
              <button
                onClick={() => onSearchEspnFreeAgents(searchQuery)}
                disabled={searchingEspn}
                className="rounded-lg border border-orange-500/50 bg-orange-500/15 px-2.5 py-1.5 font-semibold text-orange-300 hover:bg-orange-500/25 disabled:opacity-50"
                title="1 single on-demand ESPN API search for deep sleepers outside the top-100 pool"
              >
                {searchingEspn ? 'Searching...' : 'Search All ESPN FAs'}
              </button>
            )}
          </div>
        </div>

        {/* Multi-Filters & Sort Bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'PG', 'SG', 'SF', 'PF', 'C'].map((pos) => (
              <button
                key={pos}
                onClick={() => setPosFilter(pos)}
                className={`rounded px-2.5 py-1 font-semibold ${
                  posFilter === pos
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {pos}
              </button>
            ))}
            <select
              value={nbaTeamFilter}
              onChange={(e) => setNbaTeamFilter(e.target.value)}
              className="ml-1 rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 text-xs text-slate-200"
            >
              <option value="ALL">All NBA Teams</option>
              {nbaTeamsAvailable.map((abbr) => (
                <option key={abbr} value={abbr}>
                  {abbr}
                </option>
              ))}
            </select>
            <label className="ml-2 flex cursor-pointer items-center gap-1 text-slate-300">
              <input
                type="checkbox"
                checked={onlyUsable}
                onChange={(e) => setOnlyUsable(e.target.checked)}
                className="accent-orange-500"
              />
              Usable
            </label>
            <label className="ml-1.5 flex cursor-pointer items-center gap-1 text-slate-300">
              <input
                type="checkbox"
                checked={hideInjured}
                onChange={(e) => onHideInjuredChange(e.target.checked)}
                className="accent-orange-500"
              />
              Hide injured
            </label>
            <label className="ml-1.5 flex cursor-pointer items-center gap-1 text-slate-300">
              <input
                type="checkbox"
                checked={onlyOffNight}
                onChange={(e) => setOnlyOffNight(e.target.checked)}
                className="accent-orange-500"
              />
              Off-Night
            </label>
            <label className="ml-1.5 flex cursor-pointer items-center gap-1 text-slate-300">
              <input
                type="checkbox"
                checked={onlyWatchlist}
                onChange={(e) => setOnlyWatchlist(e.target.checked)}
                className="accent-orange-500"
              />
              Watchlist
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 text-xs text-slate-200"
            >
              <option value="edge">Edge Score</option>
              <option value="extraStarts">Extra Starts</option>
              <option value="impact">Projected Impact</option>
              <option value="blended">Blended FP/G</option>
              <option value="season">Season FP/G</option>
              <option value="last15">Last 15 FP/G</option>
              <option value="last7">Last 7 FP/G</option>
              <option value="trend">Trend Δ</option>
              <option value="owned">% Owned</option>
              <option value="playoff">Playoff Games</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-1"></th>
                <th className="py-2 pr-2">Player &amp; Remaining Dates</th>
                <th className="py-2 pr-2">Pos / NBA</th>
                <th className="py-2 pr-2 text-right">Extra / Upg / Rem</th>
                <th className="py-2 pr-2 text-right">Blended</th>
                <th className="py-2 pr-2 text-right">L7 / L15</th>
                <th className="py-2 pr-2 text-right">Proj Impact</th>
                <th className="py-2 pr-2 text-right">PO G</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((c) => {
                const starred = watchlistIds.includes(c.player.id);
                const compared = comparePlayerIds.includes(c.player.id);
                const poGames = poMap.get(c.player.proTeamId) ?? 0;
                return (
                  <tr
                    key={c.player.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'text/courtedge-waiver-id',
                        String(c.player.id)
                      );
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className="cursor-grab hover:bg-slate-800/40 active:cursor-grabbing"
                  >
                    <td className="py-2 pr-1">
                      <div className="flex items-center gap-1">
                        <GripVertical className="h-3.5 w-3.5 text-slate-600" />
                        <button
                          onClick={() => onToggleWatchlist(c.player.id)}
                          className={starred ? 'text-amber-400' : 'text-slate-600 hover:text-slate-300'}
                          title="Toggle Watchlist"
                        >
                          <Star className="h-3.5 w-3.5" fill={starred ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </td>
                    <td className="py-2 pr-2">
                      <button
                        onClick={() => onInspectPlayer(c.player.id)}
                        className="font-semibold text-slate-100 hover:text-orange-300"
                      >
                        {c.player.fullName}
                      </button>
                      {c.player.status === 'WAIVERS' && (
                        <span className="ml-1.5 rounded bg-amber-500/20 px-1 text-[10px] text-amber-300">
                          W
                        </span>
                      )}
                      <div className="text-[10px] text-slate-400">
                        {c.gameDateLabels.join(', ')}
                      </div>
                    </td>
                    <td className="py-2 pr-2 text-slate-400">
                      {c.player.position} · {c.player.proTeamAbbrev}
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold">
                      <span className="text-emerald-400">{c.extraStartsAdded}</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-sky-400">{c.upgradeStartsCount}</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-slate-300">{c.totalRemainingGames}</span>
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold text-slate-200">
                      {(isPoints ? c.player.blendedFPG : c.player.zScoreTotal).toFixed(1)}
                    </td>
                    <td className="py-2 pr-2 text-right text-slate-400">
                      {c.player.last7FPG.toFixed(1)} / {c.player.last15FPG.toFixed(1)}
                    </td>
                    <td className="py-2 pr-2 text-right font-bold text-emerald-400">
                      +{c.projectedWeeklyImpact.toFixed(1)} {unit}
                    </td>
                    <td className="py-2 pr-2 text-right text-slate-300">{poGames}g</td>
                    <td className="py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onToggleCompare(c.player.id)}
                          className={`rounded p-1 ${
                            compared
                              ? 'bg-sky-500/25 text-sky-300'
                              : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                          title="Compare"
                        >
                          <GitCompare className="h-3 w-3" />
                        </button>
                        {swapPickerFaId === c.player.id ? (
                          <select
                            autoFocus
                            defaultValue=""
                            onBlur={() => setSwapPickerFaId(null)}
                            onChange={(e) => {
                              const dropId = Number(e.target.value);
                              if (dropId > 0) onDropWaiverOnRoster(c.player.id, dropId);
                              setSwapPickerFaId(null);
                            }}
                            className="rounded border border-orange-500 bg-[#0B0F17] px-1.5 py-0.5 text-[10px] text-slate-100"
                          >
                            <option value="">Drop who?</option>
                            {team.roster.map((rp) => (
                              <option key={rp.id} value={rp.id}>
                                Drop {rp.fullName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <button
                            onClick={() => setSwapPickerFaId(c.player.id)}
                            className="rounded bg-orange-500/20 px-2 py-1 text-[11px] font-semibold text-orange-300 hover:bg-orange-500/30"
                          >
                            Swap
                          </button>
                        )}
                        <button
                          onClick={() => onSimulateAdd(c.player.id)}
                          className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-orange-300"
                          title="Open in Matchup Sim"
                        >
                          Sim
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
