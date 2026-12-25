import { rosterFor } from '../../../shared/src/pendingMoves';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarCheck2,
  GripVertical,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  getEffectivePlayProb,
  optimizeDailyLineup,
} from '../../../shared/src/analytics/lineupEngine';
import { getRosterForScoringPeriod } from '../../../shared/src/analytics/matchupEngine';
import { getGameMatchupFactor } from '../../../shared/src/analytics/nbaMatchupFactors';
import {
  formatScoringPeriodDate,
  getScoringPeriodShortDate,
  isGameAddableForStreaming,
  playerHasUnplayedGameOnDay,
} from '../../../shared/src/analytics/scheduleUtils';
import { getPlayerValue } from '../../../shared/src/analytics/valuationEngine';
import {
  OFF_NIGHT_MAX_GAMES,
  PRO_TEAM_MAP,
  SLOT_MAP,
} from '../../../shared/src/constants';
import type {
  InjuryOverride,
  MatchupSimulationResult,
  NormalizedLeagueData,
  NormalizedPlayer,
  ScheduledRosterMove,
} from '../../../shared/src/types';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  baseMatchup: MatchupSimulationResult;
  plannedMatchup: MatchupSimulationResult;
  injuryOverrides: Record<number, InjuryOverride>;
  scheduledMoves: ScheduledRosterMove[];
  dailyLineupOverrides: Record<number, Array<number | null>>;
  opponentExtraStreams: number;
  useMatchupFactors: boolean;
  onChangeOpponentStreams: (n: number) => void;
  onToggleMatchupFactors: () => void;
  onAddScheduledMove: (effectiveSp: number, addPlayerId: number, dropPlayerId: number) => void;
  onRemoveScheduledMove: (moveId: string) => void;
  onSetDayLineupOverride: (sp: number, slotPlayerIds: Array<number | null>) => void;
  onClearDayLineupOverride: (sp: number) => void;
  onClearAllPlanning: () => void;
  onInspectPlayer: (playerId: number) => void;
}

export const WeekPlannerView: React.FC<Props> = ({
  data,
  teamId,
  baseMatchup,
  plannedMatchup,
  injuryOverrides,
  scheduledMoves,
  dailyLineupOverrides,
  opponentExtraStreams,
  useMatchupFactors,
  onChangeOpponentStreams,
  onToggleMatchupFactors,
  onAddScheduledMove,
  onRemoveScheduledMove,
  onSetDayLineupOverride,
  onClearDayLineupOverride,
  onClearAllPlanning,
  onInspectPlayer,
}) => {
  const team = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const spNow = data.currentScoringPeriodId;
  const mp = data.currentMatchupPeriod;
  const isPoints = data.settings.isPointsLeague;
  const unit = isPoints ? 'FP' : 'Z';

  const remainingSps = useMemo(() => {
    const all = data.settings.matchupPeriods[mp] ?? [spNow, spNow + 1, spNow + 2, spNow + 3];
    const rem = all.filter((sp) => sp >= spNow);
    return rem.length > 0 ? rem : [spNow];
  }, [data.settings.matchupPeriods, mp, spNow]);

  const [selectedSp, setSelectedSp] = useState<number>(remainingSps[0]);
  const [waiverSearch, setWaiverSearch] = useState('');
  const [waiverPos, setWaiverPos] = useState('ALL');
  const [onlyPlayingSelectedDay, setOnlyPlayingSelectedDay] = useState(true);
  const [dragOverSlotIdx, setDragOverSlotIdx] = useState<number | null>(null);
  const [dragOverBenchId, setDragOverBenchId] = useState<number | null>(null);
  const [dropError, setDropError] = useState<string>('');
  const [quickAddFaId, setQuickAddFaId] = useState<number | null>(null);
  const [tapSelectedBenchId, setTapSelectedBenchId] = useState<number | null>(null);

  const activeSp = remainingSps.includes(selectedSp) ? selectedSp : remainingSps[0];
  const nowMs = Date.now();
  const scheduleFilter = useMemo(
    () => ({ onlyUnplayed: true, nowMs, scoreboard: data.scoreboard }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.scoreboard, data.capturedAt]
  );

  const rosterOnSelectedDay = useMemo(
    () =>
      getRosterForScoringPeriod(
        rosterFor(team, activeSp, data.currentScoringPeriodId),
        data.freeAgents,
        activeSp,
        scheduledMoves
      ),
    [team, data.currentScoringPeriodId, data.freeAgents, activeSp, scheduledMoves]
  );

  // Optimal lineup baseline for selected day (used when no custom override exists)
  const optimalForSelectedDay = useMemo(
    () =>
      optimizeDailyLineup(
        rosterOnSelectedDay,
        activeSp,
        data.settings,
        data.proSchedule,
        injuryOverrides,
        scheduleFilter
      ),
    [rosterOnSelectedDay, activeSp, data.settings, data.proSchedule, injuryOverrides, scheduleFilter]
  );

  // Current displayed slot array for selected day
  const currentSlotIds: Array<number | null> = useMemo(() => {
    const override = dailyLineupOverrides[activeSp];
    if (override) return override;
    return optimalForSelectedDay.assignments.map((a) => a.player?.id ?? null);
  }, [dailyLineupOverrides, activeSp, optimalForSelectedDay]);

  const starterIdSet = new Set(currentSlotIds.filter((id): id is number => id != null));

  const benchPlaying = useMemo(
    () =>
      rosterOnSelectedDay.filter(
        (p) =>
          !starterIdSet.has(p.id) &&
          playerHasUnplayedGameOnDay(p, activeSp, data.proSchedule, nowMs, data.scoreboard)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rosterOnSelectedDay, currentSlotIds, activeSp, data.proSchedule, data.scoreboard]
  );

  const benchOff = useMemo(
    () =>
      rosterOnSelectedDay.filter(
        (p) => !starterIdSet.has(p.id) && !benchPlaying.some((b) => b.id === p.id)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rosterOnSelectedDay, currentSlotIds, benchPlaying]
  );

  // Available waivers for selected day (excluding players already on rosterOnSelectedDay)
  const rosteredOnDayIds = new Set(rosterOnSelectedDay.map((p) => p.id));
  const filteredWaivers = useMemo(() => {
    const q = waiverSearch.trim().toLowerCase();
    return data.freeAgents
      .filter((fa) => {
        if (rosteredOnDayIds.has(fa.id)) return false;
        if (waiverPos !== 'ALL' && fa.position !== waiverPos) return false;
        if (
          onlyPlayingSelectedDay &&
          !isGameAddableForStreaming(
            fa,
            activeSp,
            spNow,
            data.proSchedule,
            nowMs,
            data.scoreboard
          )
        ) {
          return false;
        }
        if (
          q &&
          !fa.fullName.toLowerCase().includes(q) &&
          !fa.proTeamAbbrev.toLowerCase().includes(q) &&
          !fa.position.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => getPlayerValue(b, data.settings) - getPlayerValue(a, data.settings))
      .slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data.freeAgents,
    rosterOnSelectedDay,
    waiverSearch,
    waiverPos,
    onlyPlayingSelectedDay,
    activeSp,
    spNow,
    data.proSchedule,
    data.scoreboard,
    data.settings,
  ]);

  const getOppLabel = (p: NormalizedPlayer, sp: number): string => {
    const g = data.proSchedule[p.proTeamId]?.[sp]?.[0];
    if (!g) return 'OFF';
    const isHome = g.homeProTeamId === p.proTeamId;
    const opp = PRO_TEAM_MAP[isHome ? g.awayProTeamId : g.homeProTeamId] ?? 'NBA';
    return `${isHome ? 'vs' : '@'} ${opp}`;
  };

  const assignPlayerToSlot = (playerId: number, slotIdx: number) => {
    const slotId = data.settings.activeSlots[slotIdx];
    const p = rosterOnSelectedDay.find((x) => x.id === playerId);
    if (!p) return;
    if (!p.eligibleSlots.includes(slotId)) {
      setDropError(
        `${p.fullName} (${p.position}) is not eligible for ${SLOT_MAP[slotId] ?? 'that slot'}.`
      );
      setTimeout(() => setDropError(''), 3000);
      return;
    }
    setDropError('');
    const next = [...currentSlotIds];
    const prevIdx = next.indexOf(playerId);
    const displaced = next[slotIdx];
    next[slotIdx] = playerId;
    // If player was already in another slot, swap cleanly if displaced is eligible
    if (prevIdx !== -1 && prevIdx !== slotIdx) {
      const displacedP =
        displaced != null ? rosterOnSelectedDay.find((x) => x.id === displaced) : null;
      if (
        displacedP &&
        displacedP.eligibleSlots.includes(data.settings.activeSlots[prevIdx])
      ) {
        next[prevIdx] = displaced;
      } else {
        next[prevIdx] = null;
      }
    }
    onSetDayLineupOverride(activeSp, next);
  };

  const benchSlot = (slotIdx: number) => {
    const next = [...currentSlotIds];
    next[slotIdx] = null;
    onSetDayLineupOverride(activeSp, next);
  };

  const autoStartBenchPlayer = (playerId: number) => {
    const p = rosterOnSelectedDay.find((x) => x.id === playerId);
    if (!p) return;
    // 1. Try an open eligible slot first
    for (let i = 0; i < data.settings.activeSlots.length; i++) {
      if (currentSlotIds[i] == null && p.eligibleSlots.includes(data.settings.activeSlots[i])) {
        assignPlayerToSlot(playerId, i);
        return;
      }
    }
    // 2. Otherwise replace lowest-value eligible starter
    let worstIdx = -1;
    let worstVal = Infinity;
    for (let i = 0; i < data.settings.activeSlots.length; i++) {
      if (!p.eligibleSlots.includes(data.settings.activeSlots[i])) continue;
      const occ = rosterOnSelectedDay.find((x) => x.id === currentSlotIds[i]);
      const v = occ ? getPlayerValue(occ, data.settings) : -1;
      if (v < worstVal) {
        worstVal = v;
        worstIdx = i;
      }
    }
    if (worstIdx !== -1) assignPlayerToSlot(playerId, worstIdx);
  };

  const handleDropWaiverOnSlot = (faId: number, slotIdx: number) => {
    const fa = data.freeAgents.find((x) => x.id === faId);
    const slotId = data.settings.activeSlots[slotIdx];
    if (!fa) return;
    if (!fa.eligibleSlots.includes(slotId)) {
      setDropError(
        `${fa.fullName} (${fa.position}) is not eligible for ${SLOT_MAP[slotId] ?? 'that slot'}.`
      );
      setTimeout(() => setDropError(''), 3000);
      return;
    }
    // Pick who to drop: weakest player on rosterOnSelectedDay
    const weakest = [...rosterOnSelectedDay].sort(
      (a, b) => getPlayerValue(a, data.settings) - getPlayerValue(b, data.settings)
    )[0];
    if (!weakest) return;
    setDropError('');
    onAddScheduledMove(activeSp, fa.id, weakest.id);
    const next = [...currentSlotIds];
    next[slotIdx] = fa.id;
    onSetDayLineupOverride(activeSp, next);
  };

  // Acquisition limit check
  const movesOnSelectedDay = scheduledMoves.filter((m) => m.effectiveSp === activeSp).length;
  const dailyLimitExceeded =
    data.settings.matchupLimitPerScoringPeriod &&
    data.settings.matchupAcquisitionLimit > 0 &&
    movesOnSelectedDay > data.settings.matchupAcquisitionLimit;

  const winDelta = Number(((plannedMatchup.winProb - baseMatchup.winProb) * 100).toFixed(1));
  const scoreDelta = Number(
    (plannedMatchup.myProjectedScore - baseMatchup.myProjectedScore).toFixed(1)
  );
  const startsDelta = plannedMatchup.myRemainingStarts - baseMatchup.myRemainingStarts;
  const hasAnyPlan =
    scheduledMoves.length > 0 || Object.keys(dailyLineupOverrides).length > 0;

  const findAnyPlayer = (id: number): NormalizedPlayer | undefined =>
    [...team.roster, ...(team.pendingMoves?.added ?? [])].find((p) => p.id === id) ?? data.freeAgents.find((p) => p.id === id);

  return (
    <div className="space-y-5">
      {/* Top Live Scenario Impact Banner */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
                Interactive Daily Week Planner (Week {mp})
              </h2>
              <p className="text-xs text-slate-400">
                Build custom test lineups for each day &amp; schedule dated Add/Drop chains to see live Monte Carlo win-odds impact
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onToggleMatchupFactors}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                useMatchupFactors
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-800 text-slate-400'
              }`}
            >
              Pace/DvP: {useMatchupFactors ? 'ON' : 'OFF'}
            </button>
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] px-2 py-1 text-xs">
              <span className="text-slate-400">Opp Streams:</span>
              {[0, 1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => onChangeOpponentStreams(n)}
                  className={`rounded px-1.5 py-0.5 font-bold ${
                    opponentExtraStreams === n
                      ? 'bg-rose-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  +{n}
                </button>
              ))}
            </div>
            {dailyLineupOverrides[activeSp] && (
              <button
                onClick={() => onClearDayLineupOverride(activeSp)}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-orange-500/50"
              >
                <Sparkles className="h-3.5 w-3.5 text-orange-400" /> Auto-Optimize Day
              </button>
            )}
            {hasAnyPlan && (
              <button
                onClick={onClearAllPlanning}
                className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Plan
              </button>
            )}
          </div>
        </div>

        {/* Impact KPI Row */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs tabular-nums">
          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">
              Matchup Win Prob
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-slate-100">
                {Math.round(plannedMatchup.winProb * 100)}%
              </span>
              {winDelta !== 0 && (
                <span
                  className={`font-bold ${
                    winDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  ({winDelta > 0 ? '+' : ''}
                  {winDelta}%)
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">
              Projected Score
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-orange-300">
                {plannedMatchup.myProjectedScore}
              </span>
              {scoreDelta !== 0 && (
                <span
                  className={`font-bold ${
                    scoreDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  ({scoreDelta > 0 ? '+' : ''}
                  {scoreDelta})
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">
              Floor – Ceiling (P10–P90)
            </div>
            <div className="mt-1 text-base font-bold text-slate-200">
              {plannedMatchup.myFloor} – {plannedMatchup.myCeiling}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">
              Remaining Active Starts
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-sky-300">
                {plannedMatchup.myRemainingStarts}
              </span>
              {startsDelta !== 0 && (
                <span
                  className={`font-bold ${
                    startsDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  ({startsDelta > 0 ? '+' : ''}
                  {startsDelta})
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
            <div className="text-[10px] font-semibold uppercase text-slate-400">
              Planned Adds
            </div>
            <div className="mt-1 text-lg font-extrabold text-slate-100">
              {scheduledMoves.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {team.remainingAcquisitionsThisWeek === -1 ? '∞' : team.remainingAcquisitionsThisWeek} left
              </span>
            </div>
          </div>
        </div>

        {dailyLimitExceeded && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            You have {movesOnSelectedDay} moves scheduled on{' '}
            {getScoringPeriodShortDate(activeSp, data.proSchedule)}, exceeding your league&apos;s{' '}
            {data.settings.matchupAcquisitionLimit}/day acquisition limit.
          </div>
        )}
        {dropError && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {dropError}
          </div>
        )}
      </div>

      {/* Day Selector Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {remainingSps.map((sp) => {
          const dayProj = plannedMatchup.dailyTrajectory.find(
            (d) => !d.isAnchor && d.scoringPeriodId === sp
          );
          const nbaGames = data.nbaGamesPerDay[sp] ?? 0;
          const isOff = nbaGames > 0 && nbaGames <= OFF_NIGHT_MAX_GAMES;
          const isSelected = sp === activeSp;
          const isCustom = Boolean(dailyLineupOverrides[sp]);
          const dayMoves = scheduledMoves.filter((m) => m.effectiveSp === sp).length;

          return (
            <button
              key={sp}
              onClick={() => setSelectedSp(sp)}
              className={`rounded-xl border p-3 text-left transition-all ${
                isSelected
                  ? 'border-orange-500 bg-orange-500/15 ring-1 ring-orange-500/40'
                  : 'border-slate-800 bg-[#121824] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-100">
                <span>{formatScoringPeriodDate(sp, data.proSchedule, spNow)}</span>
                {isOff && (
                  <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] text-emerald-300">
                    OFF
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>{dayProj?.myStarts ?? 0}/{data.settings.activeSlots.length} starts</span>
                <span className="font-semibold text-orange-300">
                  {dayProj?.myDailyProj ?? 0} {unit}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {isCustom && (
                  <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                    CUSTOM
                  </span>
                )}
                {dayMoves > 0 && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                    +{dayMoves} MOVE
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 3-Column Interactive Day Builder */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Column 1: Starting Slots */}
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-orange-300">
              Starting Slots ({getScoringPeriodShortDate(activeSp, data.proSchedule)})
            </h3>
            <span className="text-[11px] text-slate-400">Drop Bench or Waiver here</span>
          </div>
          <div className="space-y-2">
            {data.settings.activeSlots.map((slotId, idx) => {
              const pid = currentSlotIds[idx];
              const p =
                pid != null
                  ? rosterOnSelectedDay.find((x) => x.id === pid) ?? null
                  : null;
              const hasGame =
                p != null &&
                playerHasUnplayedGameOnDay(p, activeSp, data.proSchedule, nowMs, data.scoreboard);
              const prob = p ? getEffectivePlayProb(p, injuryOverrides) : 0;
              const projVal = p && hasGame ? getPlayerValue(p, data.settings) * prob : 0;
              const isOver = dragOverSlotIdx === idx;
              const tapBenchPlayer =
                tapSelectedBenchId != null
                  ? rosterOnSelectedDay.find((x) => x.id === tapSelectedBenchId) ?? null
                  : null;
              const isTapEligible =
                tapBenchPlayer != null && tapBenchPlayer.eligibleSlots.includes(slotId);

              return (
                <div
                  key={`${slotId}-${idx}`}
                  onClick={() => {
                    if (isTapEligible && tapSelectedBenchId != null) {
                      assignPlayerToSlot(tapSelectedBenchId, idx);
                      setTapSelectedBenchId(null);
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverSlotIdx(idx);
                  }}
                  onDragLeave={() => setDragOverSlotIdx((cur) => (cur === idx ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverSlotIdx(null);
                    const rosterPid = Number(
                      e.dataTransfer.getData('text/courtedge-planner-roster-id')
                    );
                    if (rosterPid > 0) {
                      assignPlayerToSlot(rosterPid, idx);
                      return;
                    }
                    const waiverPid = Number(
                      e.dataTransfer.getData('text/courtedge-planner-waiver-id')
                    );
                    if (waiverPid > 0) {
                      handleDropWaiverOnSlot(waiverPid, idx);
                    }
                  }}
                  className={`flex items-center justify-between rounded-lg border p-2.5 text-xs transition-all ${
                    isOver || isTapEligible
                      ? 'cursor-pointer border-orange-400 bg-orange-500/20 ring-2 ring-orange-400/40'
                      : p
                        ? 'border-slate-800 bg-[#0E1420]'
                        : 'border-dashed border-slate-700 bg-[#0B0F17]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-9 shrink-0 rounded bg-slate-800 py-0.5 text-center font-bold text-orange-300">
                      {SLOT_MAP[slotId] ?? `S${slotId}`}
                    </span>
                    {p ? (
                      <div
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData(
                            'text/courtedge-planner-roster-id',
                            String(p.id)
                          )
                        }
                        className="min-w-0 cursor-grab"
                      >
                        <button
                          onClick={() => onInspectPlayer(p.id)}
                          className="block truncate font-semibold text-slate-100 hover:text-orange-300"
                        >
                          {p.fullName}
                        </button>
                        <div className="text-[10px] text-slate-400">
                          {p.proTeamAbbrev} · {getOppLabel(p, activeSp)}
                          {(() => {
                            const mf = getGameMatchupFactor(p.proTeamId, activeSp, data.proSchedule);
                            if (mf.tier === 'EASY')
                              return <span className="ml-1 font-bold text-emerald-400">EASY</span>;
                            if (mf.tier === 'TOUGH')
                              return <span className="ml-1 font-bold text-rose-400">TOUGH</span>;
                            return null;
                          })()}
                          {p.injuryStatus !== 'ACTIVE' && (
                            <span className="ml-1 text-amber-300">({p.injuryStatus})</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="italic text-slate-500">
                        Open {SLOT_MAP[slotId]} slot
                      </span>
                    )}
                  </div>

                  {p && (
                    <div className="flex shrink-0 items-center gap-2 tabular-nums">
                      <span className="font-bold text-emerald-400">
                        {projVal.toFixed(1)}
                      </span>
                      <button
                        onClick={() => benchSlot(idx)}
                        className="rounded bg-slate-800 p-1 text-slate-400 hover:text-rose-300"
                        title="Move to Bench"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Column 2: Bench / Roster on Selected Day */}
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
              Bench ({benchPlaying.length} playing · {benchOff.length} off)
            </h3>
            <span className="text-[11px] text-slate-400">Drop Waiver here to Swap</span>
          </div>

          <div className="space-y-2">
            {benchPlaying.map((p) => {
              const isOver = dragOverBenchId === p.id;
              return (
                <div
                  key={p.id}
                  draggable
                  onDragStart={(e) =>
                    e.dataTransfer.setData('text/courtedge-planner-roster-id', String(p.id))
                  }
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverBenchId(p.id);
                  }}
                  onDragLeave={() => setDragOverBenchId((c) => (c === p.id ? null : c))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverBenchId(null);
                    const faId = Number(
                      e.dataTransfer.getData('text/courtedge-planner-waiver-id')
                    );
                    if (faId > 0) onAddScheduledMove(activeSp, faId, p.id);
                  }}
                  className={`flex cursor-grab items-center justify-between rounded-lg border p-2.5 text-xs ${
                    isOver
                      ? 'border-emerald-400 bg-emerald-500/20'
                      : 'border-emerald-500/25 bg-emerald-500/5'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <div className="min-w-0">
                      <button
                        onClick={() => onInspectPlayer(p.id)}
                        className="block truncate font-semibold text-slate-100 hover:text-orange-300"
                      >
                        {p.fullName}
                      </button>
                      <div className="text-[10px] text-emerald-300/90">
                        {p.position} · {p.proTeamAbbrev} · {getOppLabel(p, activeSp)}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    <span className="font-semibold text-slate-200">
                      {p.blendedFPG.toFixed(1)}
                    </span>
                    <button
                      onClick={() =>
                        setTapSelectedBenchId((cur) => (cur === p.id ? null : p.id))
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        tapSelectedBenchId === p.id
                          ? 'bg-orange-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                      title="Tap to select, then tap a starting slot"
                    >
                      {tapSelectedBenchId === p.id ? 'Selected' : 'Pick Slot'}
                    </button>
                    <button
                      onClick={() => autoStartBenchPlayer(p.id)}
                      className="rounded bg-emerald-500/20 p-1 text-emerald-300 hover:bg-emerald-500/30"
                      title="Move to Starting Lineup"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {benchOff.map((p) => {
              const isOver = dragOverBenchId === p.id;
              return (
                <div
                  key={p.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverBenchId(p.id);
                  }}
                  onDragLeave={() => setDragOverBenchId((c) => (c === p.id ? null : c))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverBenchId(null);
                    const faId = Number(
                      e.dataTransfer.getData('text/courtedge-planner-waiver-id')
                    );
                    if (faId > 0) onAddScheduledMove(activeSp, faId, p.id);
                  }}
                  className={`flex items-center justify-between rounded-lg border p-2 text-xs ${
                    isOver
                      ? 'border-orange-400 bg-orange-500/20'
                      : 'border-slate-800/80 bg-[#0B0F17] opacity-75'
                  }`}
                >
                  <div className="min-w-0">
                    <button
                      onClick={() => onInspectPlayer(p.id)}
                      className="block truncate font-medium text-slate-300 hover:text-orange-300"
                    >
                      {p.fullName}
                    </button>
                    <div className="text-[10px] text-slate-500">
                      {p.position} · {p.proTeamAbbrev} · No game
                    </div>
                  </div>
                  <span className="tabular-nums text-[11px] text-slate-500">
                    {p.blendedFPG.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Column 3: Draggable Waiver Pool for Selected Day */}
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Waiver Pool ({filteredWaivers.length})
            </h3>
            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={onlyPlayingSelectedDay}
                onChange={(e) => setOnlyPlayingSelectedDay(e.target.checked)}
                className="accent-orange-500"
              />
              Plays {getScoringPeriodShortDate(activeSp, data.proSchedule)}
            </label>
          </div>

          <div className="mb-2.5 flex gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={waiverSearch}
                onChange={(e) => setWaiverSearch(e.target.value)}
                placeholder="Search waivers..."
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] py-1.5 pl-7 pr-2 text-xs text-slate-100 focus:border-orange-500 focus:outline-none"
              />
            </div>
            <select
              value={waiverPos}
              onChange={(e) => setWaiverPos(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#0B0F17] px-2 text-xs text-slate-200"
            >
              {['ALL', 'PG', 'SG', 'SF', 'PF', 'C'].map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
            {filteredWaivers.map((fa) => (
              <div
                key={fa.id}
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData('text/courtedge-planner-waiver-id', String(fa.id))
                }
                className="flex cursor-grab items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-2.5 py-2 text-xs hover:border-slate-700 active:cursor-grabbing"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-600" />
                  <div className="min-w-0">
                    <button
                      onClick={() => onInspectPlayer(fa.id)}
                      className="block truncate font-semibold text-slate-100 hover:text-orange-300"
                    >
                      {fa.fullName}
                    </button>
                    <div className="text-[10px] text-slate-400">
                      {fa.position} · {fa.proTeamAbbrev} · {getOppLabel(fa, activeSp)}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  <span className="font-bold text-orange-300">
                    {fa.blendedFPG.toFixed(1)}
                  </span>
                  {quickAddFaId === fa.id ? (
                    <select
                      autoFocus
                      defaultValue=""
                      onBlur={() => setQuickAddFaId(null)}
                      onChange={(e) => {
                        const dropId = Number(e.target.value);
                        if (dropId > 0) onAddScheduledMove(activeSp, fa.id, dropId);
                        setQuickAddFaId(null);
                      }}
                      className="w-24 rounded border border-orange-500 bg-[#0B0F17] px-1 py-0.5 text-[10px] text-slate-100"
                    >
                      <option value="">Drop...</option>
                      {rosterOnSelectedDay.map((rp) => (
                        <option key={rp.id} value={rp.id}>
                          {rp.fullName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      onClick={() => setQuickAddFaId(fa.id)}
                      className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                    >
                      +Add
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Scheduled Moves Timeline */}
      {scheduledMoves.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            Scheduled Multi-Day Add/Drop Timeline ({scheduledMoves.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {[...scheduledMoves]
              .sort((a, b) => a.effectiveSp - b.effectiveSp)
              .map((m) => {
                const addP = findAnyPlayer(m.addPlayerId);
                const dropP = findAnyPlayer(m.dropPlayerId);
                return (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs"
                  >
                    <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-300">
                      {getScoringPeriodShortDate(m.effectiveSp, data.proSchedule)}
                    </span>
                    <span className="text-rose-300 line-through">
                      {dropP?.fullName ?? m.dropPlayerId}
                    </span>
                    <span className="text-slate-500">→</span>
                    <span className="font-bold text-emerald-300">
                      {addP?.fullName ?? m.addPlayerId}
                    </span>
                    <button
                      onClick={() => onRemoveScheduledMove(m.id)}
                      className="text-slate-500 hover:text-slate-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
};
