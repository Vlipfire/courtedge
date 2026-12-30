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
      <div className="ce-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FDF1EC] text-[#B3401D]">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#16181D]">
                Interactive Daily Week Planner (Week {mp})
              </h2>
              <p className="text-xs text-[#5B616E]">
                Build custom test lineups for each day &amp; schedule dated Add/Drop chains to see live Monte Carlo win-odds impact
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onToggleMatchupFactors}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                useMatchupFactors
                  ? 'border-[#1B6B4A]/25 bg-[#ECF7F1] text-[#1B6B4A]'
                  : 'border-black/[0.08] bg-[#EFECE5] text-[#5B616E]'
              }`}
            >
              Pace/DvP: {useMatchupFactors ? 'ON' : 'OFF'}
            </button>
            <div className="flex items-center gap-1 rounded-lg border border-black/[0.06] bg-[#F6F5F0] px-2 py-1 text-xs">
              <span className="text-[#5B616E]">Opp Streams:</span>
              {[0, 1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => onChangeOpponentStreams(n)}
                  className={`rounded px-1.5 py-0.5 font-bold ${
                    opponentExtraStreams === n
                      ? 'bg-[#C62839] text-white'
                      : 'text-[#5B616E] hover:text-[#23262F]'
                  }`}
                >
                  +{n}
                </button>
              ))}
            </div>
            {dailyLineupOverrides[activeSp] && (
              <button
                onClick={() => onClearDayLineupOverride(activeSp)}
                className="flex items-center gap-1 rounded-lg border border-black/[0.08] bg-[#EFECE5] px-2.5 py-1.5 text-xs font-semibold text-[#23262F] hover:border-[#C84B24]/25"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#B3401D]" /> Auto-Optimize Day
              </button>
            )}
            {hasAnyPlan && (
              <button
                onClick={onClearAllPlanning}
                className="flex items-center gap-1 rounded-lg border border-[#C62839]/25 bg-[#FDEEEF] px-2.5 py-1.5 text-xs font-semibold text-[#C62839] hover:bg-[#FDEEEF]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Plan
              </button>
            )}
          </div>
        </div>

        {/* Impact KPI Row */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs tabular-nums">
          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="text-[10px] font-semibold uppercase text-[#5B616E]">
              Matchup Win Prob
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-[#16181D]">
                {Math.round(plannedMatchup.winProb * 100)}%
              </span>
              {winDelta !== 0 && (
                <span
                  className={`font-bold ${
                    winDelta > 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'
                  }`}
                >
                  ({winDelta > 0 ? '+' : ''}
                  {winDelta}%)
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="text-[10px] font-semibold uppercase text-[#5B616E]">
              Projected Score
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-[#B3401D]">
                {plannedMatchup.myProjectedScore}
              </span>
              {scoreDelta !== 0 && (
                <span
                  className={`font-bold ${
                    scoreDelta > 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'
                  }`}
                >
                  ({scoreDelta > 0 ? '+' : ''}
                  {scoreDelta})
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="text-[10px] font-semibold uppercase text-[#5B616E]">
              Floor – Ceiling (P10–P90)
            </div>
            <div className="mt-1 text-base font-bold text-[#23262F]">
              {plannedMatchup.myFloor} – {plannedMatchup.myCeiling}
            </div>
          </div>

          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="text-[10px] font-semibold uppercase text-[#5B616E]">
              Remaining Active Starts
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-[#2557A7]">
                {plannedMatchup.myRemainingStarts}
              </span>
              {startsDelta !== 0 && (
                <span
                  className={`font-bold ${
                    startsDelta > 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'
                  }`}
                >
                  ({startsDelta > 0 ? '+' : ''}
                  {startsDelta})
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="text-[10px] font-semibold uppercase text-[#5B616E]">
              Planned Adds
            </div>
            <div className="mt-1 text-lg font-extrabold text-[#16181D]">
              {scheduledMoves.length}{' '}
              <span className="text-xs font-normal text-[#5B616E]">
                / {team.remainingAcquisitionsThisWeek === -1 ? '∞' : team.remainingAcquisitionsThisWeek} left
              </span>
            </div>
          </div>
        </div>

        {dailyLimitExceeded && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#A16207]/25 bg-[#FEF7E6] px-3 py-2 text-xs text-[#9A5B0A]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            You have {movesOnSelectedDay} moves scheduled on{' '}
            {getScoringPeriodShortDate(activeSp, data.proSchedule)}, exceeding your league&apos;s{' '}
            {data.settings.matchupAcquisitionLimit}/day acquisition limit.
          </div>
        )}
        {dropError && (
          <div className="mt-3 rounded-lg border border-[#C62839]/25 bg-[#FDEEEF] px-3 py-2 text-xs text-[#C62839]">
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
                  ? 'border-[#C84B24]/45 bg-[#FDF1EC] ring-1 ring-[#C84B24]/30'
                  : 'border-black/[0.08] bg-white hover:border-black/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#16181D]">
                <span>{formatScoringPeriodDate(sp, data.proSchedule, spNow)}</span>
                {isOff && (
                  <span className="rounded bg-[#ECF7F1] px-1 py-0.5 text-[9px] text-[#1B6B4A]">
                    OFF
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#5B616E] tabular-nums">
                <span>{dayProj?.myStarts ?? 0}/{data.settings.activeSlots.length} starts</span>
                <span className="font-semibold text-[#B3401D]">
                  {dayProj?.myDailyProj ?? 0} {unit}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {isCustom && (
                  <span className="rounded bg-[#EEF4FC] px-1.5 py-0.5 text-[9px] font-bold text-[#2557A7]">
                    CUSTOM
                  </span>
                )}
                {dayMoves > 0 && (
                  <span className="rounded bg-[#ECF7F1] px-1.5 py-0.5 text-[9px] font-bold text-[#1B6B4A]">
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
        <div className="ce-card p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#B3401D]">
              Starting Slots ({getScoringPeriodShortDate(activeSp, data.proSchedule)})
            </h3>
            <span className="text-[11px] text-[#5B616E]">Drop Bench or Waiver here</span>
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
                      ? 'cursor-pointer border-[#C84B24]/45 bg-[#FDF1EC] ring-2 ring-[#C84B24]/25'
                      : p
                        ? 'border-black/[0.08] bg-[#F6F5F0]'
                        : 'border-dashed border-black/[0.08] bg-[#F6F5F0]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-9 shrink-0 rounded bg-[#EFECE5] py-0.5 text-center font-bold text-[#B3401D]">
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
                          className="block truncate font-semibold text-[#16181D] hover:text-[#B3401D]"
                        >
                          {p.fullName}
                        </button>
                        <div className="text-[10px] text-[#5B616E]">
                          {p.proTeamAbbrev} · {getOppLabel(p, activeSp)}
                          {(() => {
                            const mf = getGameMatchupFactor(p.proTeamId, activeSp, data.proSchedule);
                            if (mf.tier === 'EASY')
                              return <span className="ml-1 font-bold text-[#1B6B4A]">EASY</span>;
                            if (mf.tier === 'TOUGH')
                              return <span className="ml-1 font-bold text-[#C62839]">TOUGH</span>;
                            return null;
                          })()}
                          {p.injuryStatus !== 'ACTIVE' && (
                            <span className="ml-1 text-[#9A5B0A]">({p.injuryStatus})</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="italic text-[#7A808D]">
                        Open {SLOT_MAP[slotId]} slot
                      </span>
                    )}
                  </div>

                  {p && (
                    <div className="flex shrink-0 items-center gap-2 tabular-nums">
                      <span className="font-bold text-[#1B6B4A]">
                        {projVal.toFixed(1)}
                      </span>
                      <button
                        onClick={() => benchSlot(idx)}
                        className="rounded bg-[#EFECE5] p-1 text-[#5B616E] hover:text-[#C62839]"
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
        <div className="ce-card p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#2557A7]">
              Bench ({benchPlaying.length} playing · {benchOff.length} off)
            </h3>
            <span className="text-[11px] text-[#5B616E]">Drop Waiver here to Swap</span>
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
                      ? 'border-[#1B6B4A]/45 bg-[#ECF7F1]'
                      : 'border-[#1B6B4A]/25 bg-[#1B6B4A]/5'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#7A808D]" />
                    <div className="min-w-0">
                      <button
                        onClick={() => onInspectPlayer(p.id)}
                        className="block truncate font-semibold text-[#16181D] hover:text-[#B3401D]"
                      >
                        {p.fullName}
                      </button>
                      <div className="text-[10px] text-[#1B6B4A]/90">
                        {p.position} · {p.proTeamAbbrev} · {getOppLabel(p, activeSp)}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                    <span className="font-semibold text-[#23262F]">
                      {p.blendedFPG.toFixed(1)}
                    </span>
                    <button
                      onClick={() =>
                        setTapSelectedBenchId((cur) => (cur === p.id ? null : p.id))
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        tapSelectedBenchId === p.id
                          ? 'bg-[#C84B24] text-white'
                          : 'bg-[#EFECE5] text-[#3F4552]'
                      }`}
                      title="Tap to select, then tap a starting slot"
                    >
                      {tapSelectedBenchId === p.id ? 'Selected' : 'Pick Slot'}
                    </button>
                    <button
                      onClick={() => autoStartBenchPlayer(p.id)}
                      className="rounded bg-[#ECF7F1] p-1 text-[#1B6B4A] hover:bg-[#1B6B4A]/30"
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
                      ? 'border-[#C84B24]/45 bg-[#FDF1EC]'
                      : 'border-black/[0.08] bg-[#F6F5F0] opacity-75'
                  }`}
                >
                  <div className="min-w-0">
                    <button
                      onClick={() => onInspectPlayer(p.id)}
                      className="block truncate font-medium text-[#3F4552] hover:text-[#B3401D]"
                    >
                      {p.fullName}
                    </button>
                    <div className="text-[10px] text-[#7A808D]">
                      {p.position} · {p.proTeamAbbrev} · No game
                    </div>
                  </div>
                  <span className="tabular-nums text-[11px] text-[#7A808D]">
                    {p.blendedFPG.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Column 3: Draggable Waiver Pool for Selected Day */}
        <div className="ce-card p-4 lg:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B6B4A]">
              Waiver Pool ({filteredWaivers.length})
            </h3>
            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-[#3F4552]">
              <input
                type="checkbox"
                checked={onlyPlayingSelectedDay}
                onChange={(e) => setOnlyPlayingSelectedDay(e.target.checked)}
                className="accent-[#C84B24]"
              />
              Plays {getScoringPeriodShortDate(activeSp, data.proSchedule)}
            </label>
          </div>

          <div className="mb-2.5 flex gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-[#5B616E]" />
              <input
                type="text"
                value={waiverSearch}
                onChange={(e) => setWaiverSearch(e.target.value)}
                placeholder="Search waivers..."
                className="w-full rounded-lg border border-black/[0.09] bg-white py-1.5 pl-7 pr-2 text-xs text-[#16181D] focus:border-[#C84B24]/45 focus:outline-none"
              />
            </div>
            <select
              value={waiverPos}
              onChange={(e) => setWaiverPos(e.target.value)}
              className="rounded-lg border border-black/[0.09] bg-white px-2 text-xs text-[#23262F]"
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
                className="flex cursor-grab items-center justify-between rounded-lg border border-black/[0.06] bg-[#F6F5F0] px-2.5 py-2 text-xs hover:border-black/[0.08] active:cursor-grabbing"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#8A909E]" />
                  <div className="min-w-0">
                    <button
                      onClick={() => onInspectPlayer(fa.id)}
                      className="block truncate font-semibold text-[#16181D] hover:text-[#B3401D]"
                    >
                      {fa.fullName}
                    </button>
                    <div className="text-[10px] text-[#5B616E]">
                      {fa.position} · {fa.proTeamAbbrev} · {getOppLabel(fa, activeSp)}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
                  <span className="font-bold text-[#B3401D]">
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
                      className="w-24 rounded border border-[#C84B24]/45 bg-[#F6F5F0] px-1 py-0.5 text-[10px] text-[#16181D]"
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
                      className="rounded bg-[#ECF7F1] px-1.5 py-0.5 text-[10px] font-bold text-[#1B6B4A] hover:bg-[#1B6B4A]/30"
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
        <div className="ce-card p-4">
          <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#3F4552]">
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
                    className="flex items-center gap-2 rounded-lg border border-black/[0.09] bg-white px-3 py-1.5 text-xs"
                  >
                    <span className="rounded bg-[#FDF1EC] px-1.5 py-0.5 text-[10px] font-bold text-[#B3401D]">
                      {getScoringPeriodShortDate(m.effectiveSp, data.proSchedule)}
                    </span>
                    <span className="text-[#C62839] line-through">
                      {dropP?.fullName ?? m.dropPlayerId}
                    </span>
                    <span className="text-[#7A808D]">→</span>
                    <span className="font-bold text-[#1B6B4A]">
                      {addP?.fullName ?? m.addPlayerId}
                    </span>
                    <button
                      onClick={() => onRemoveScheduledMove(m.id)}
                      className="text-[#7A808D] hover:text-[#16181D]"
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
