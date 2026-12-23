import { ArrowLeftRight, GripVertical, Lock, RefreshCw, Sparkles, Undo2 } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatScoringPeriodDate } from '../../../shared/src/analytics/scheduleUtils';
import { BENCH_SLOT_ID, IR_SLOT_ID, PRO_TEAM_MAP } from '../../../shared/src/constants';
import type {
  InjuryOverride,
  NormalizedLeagueData,
  NormalizedPlayer,
} from '../../../shared/src/types';
import { fetchDayRoster } from '../../../shared/src/write/espnWriteClient';
import {
  canPlay,
  diffLineup,
  getLockReason,
  movePlayer,
  optimizeDay,
  slotName,
  type DayPlayer,
  type DayRoster,
  type LineupTarget,
} from '../../../shared/src/write/lineupPlan';
import { haptic, type EspnMembership } from '../native/espnNative';
import { LineupConfirmModal, type PlannedDay } from './LineupConfirmModal';

interface Props {
  data: NormalizedLeagueData;
  /** undefined while the sign-in check is running. */
  me: EspnMembership | null | undefined;
  teamId: number;
  injuryOverrides: Record<number, InjuryOverride>;
  onOpenLeague: () => void;
  onSaved: () => void;
  /** Set when a lineup alert was tapped: optimize today and open the review. */
  fixToday: boolean;
  onFixTodayHandled: () => void;
}

interface Row {
  key: string;
  slotId: number;
  player: DayPlayer | null;
}

export const LineupEditorView: React.FC<Props> = ({
  data,
  me,
  teamId,
  injuryOverrides,
  onOpenLeague,
  onSaved,
  fixToday,
  onFixTodayHandled,
}) => {
  const spNow = data.currentScoringPeriodId;
  const days = useMemo(
    () => (data.settings.matchupPeriods[data.currentMatchupPeriod] ?? [spNow]).filter((sp) => sp >= spNow),
    [data, spNow]
  );

  const [sp, setSp] = useState(days[0] ?? spNow);
  const [rosters, setRosters] = useState<Record<number, DayRoster>>({});
  const [drafts, setDrafts] = useState<Record<number, LineupTarget>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [plan, setPlan] = useState<PlannedDay[] | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const dragId = useRef<number | null>(null);

  // Locks depend on the clock, so re-evaluate them while the screen is open.
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const loadDay = useCallback(
    async (day: number) => {
      const roster = await fetchDayRoster(data.leagueId, data.seasonId, teamId, day);
      setRosters((prev) => ({ ...prev, [day]: roster }));
      return roster;
    },
    [data.leagueId, data.seasonId, teamId]
  );

  const reload = useCallback(
    async (day: number) => {
      setBusy(true);
      setMessage('');
      try {
        await loadDay(day);
        setDrafts((prev) => ({ ...prev, [day]: {} }));
      } catch {
        setMessage("Couldn't load this day from ESPN. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    },
    [loadDay]
  );

  const isMine = me?.teamId === teamId;
  useEffect(() => {
    setSelected(null);
    if (isMine && !rosters[sp]) void reload(sp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, isMine]);

  const playersById = useMemo(() => {
    const team = data.teams.find((t) => t.id === teamId);
    return new Map<number, NormalizedPlayer>((team?.roster ?? []).map((p) => [p.id, p]));
  }, [data, teamId]);

  useEffect(() => {
    const today = rosters[spNow];
    if (!fixToday || !today) return;
    onFixTodayHandled();
    setSp(spNow);
    try {
      const target = optimizeDay(today, playersById, data, Date.now(), injuryOverrides);
      const diff = diffLineup(today, target, data, Date.now());
      setDrafts((prev) => ({ ...prev, [spNow]: target }));
      if (diff.moves.length > 0) setPlan([{ day: today, diff }]);
      else setMessage("Your bench can't improve today's lineup. Check Waivers for a pickup.");
    } catch (e: any) {
      setMessage(e.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixToday, rosters]);

  const day = rosters[sp];
  const draft = drafts[sp] ?? {};

  const rows = useMemo(() => {
    if (!day) return { starters: [] as Row[], bench: [] as Row[], ir: [] as Row[] };
    const at = (slotId: number) =>
      day.players.filter((p) => (draft[p.playerId] ?? p.slotId) === slotId);
    const seen: Record<number, number> = {};
    const starters = data.settings.activeSlots.map((slotId, i) => {
      const n = seen[slotId] ?? 0;
      seen[slotId] = n + 1;
      return { key: `s${i}`, slotId, player: at(slotId)[n] ?? null };
    });
    const bench: Row[] = at(BENCH_SLOT_ID).map((p) => ({ key: `b${p.playerId}`, slotId: BENCH_SLOT_ID, player: p }));
    bench.push({ key: 'b-open', slotId: BENCH_SLOT_ID, player: null });
    const irPlayers = at(IR_SLOT_ID);
    const ir = Array.from({ length: Math.max(data.settings.irSlotCount, irPlayers.length) }, (_, i) => ({
      key: `i${i}`,
      slotId: IR_SLOT_ID,
      player: irPlayers[i] ?? null,
    }));
    return { starters, bench, ir };
  }, [day, draft, data.settings]);

  if (me === undefined) {
    return <p className="p-6 text-sm text-slate-400">Checking your ESPN sign-in...</p>;
  }
  if (!me || !isMine) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-6 text-sm text-slate-300">
        <p>
          {me
            ? 'You can only set the lineup for your own team. Switch to it in the menu above.'
            : 'Sign in with the ESPN account that owns a team in this league to set your lineup.'}
        </p>
        {!me && (
          <button
            onClick={onOpenLeague}
            className="mt-4 min-h-11 rounded-lg bg-orange-500 px-5 font-bold text-slate-950"
          >
            Sign in to ESPN
          </button>
        )}
      </div>
    );
  }

  const tryMove = (playerId: number, row: Row) => {
    if (!day || row.player?.playerId === playerId) return;
    const from = draft[playerId] ?? day.players.find((p) => p.playerId === playerId)?.slotId;
    if (from === row.slotId && row.slotId === BENCH_SLOT_ID) return;
    const res = movePlayer(day, draft, playerId, row.slotId, row.player?.playerId ?? null, data, Date.now());
    if ('error' in res) {
      setMessage(res.error);
      haptic('reject');
      return;
    }
    setMessage('');
    haptic('tick');
    setDrafts((prev) => ({ ...prev, [sp]: res.target }));
  };

  const tapRow = (row: Row) => {
    if (selected == null) {
      if (!row.player || !day) return;
      const lock = getLockReason(row.player, day, data, Date.now());
      setMessage(lock ? `${row.player.name}: ${lock.toLowerCase()}.` : '');
      if (!lock) setSelected(row.player.playerId);
      return;
    }
    tryMove(selected, row);
    setSelected(null);
  };

  const dropAt = (x: number, y: number) => {
    const playerId = dragId.current;
    dragId.current = null;
    setSelected(null);
    const key = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-row]')?.dataset.row;
    const row = [...rows.starters, ...rows.bench, ...rows.ir].find((r) => r.key === key);
    if (playerId != null && row) tryMove(playerId, row);
  };

  const optimizeSelected = () => {
    if (!day) return;
    try {
      setDrafts((prev) => ({
        ...prev,
        [sp]: optimizeDay(day, playersById, data, Date.now(), injuryOverrides),
      }));
      setMessage('');
    } catch (e: any) {
      setMessage(e.message);
    }
  };

  const planWeek = async () => {
    setBusy(true);
    setMessage('');
    try {
      const planned: PlannedDay[] = [];
      for (const d of days) {
        const roster = await loadDay(d);
        const target = optimizeDay(roster, playersById, data, Date.now(), injuryOverrides);
        setDrafts((prev) => ({ ...prev, [d]: target }));
        const diff = diffLineup(roster, target, data, Date.now());
        if (diff.moves.length > 0) planned.push({ day: roster, diff });
      }
      if (planned.length > 0) setPlan(planned);
      else setMessage('Every remaining day this week is already optimal.');
    } catch (e: any) {
      setMessage(e?.message ?? "Couldn't load the week from ESPN.");
    } finally {
      setBusy(false);
    }
  };

  const diff = day ? diffLineup(day, draft, data, nowMs) : null;
  const changed = new Set(diff?.moves.map((m) => m.playerId));
  const selectedPlayer = day?.players.find((p) => p.playerId === selected) ?? null;

  const opponent = (p: DayPlayer) => {
    const g = data.proSchedule[p.proTeamId]?.[sp]?.[0];
    if (!g) return 'No game';
    const home = g.homeProTeamId === p.proTeamId;
    const time = g.date
      ? new Date(g.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : '';
    return `${home ? 'vs' : '@'} ${PRO_TEAM_MAP[home ? g.awayProTeamId : g.homeProTeamId] ?? 'NBA'} ${time}`;
  };

  const renderRow = (row: Row) => {
    const p = row.player;
    const lock = p && day ? getLockReason(p, day, data, nowMs) : null;
    const isTarget =
      selectedPlayer != null &&
      p?.playerId !== selected &&
      !lock &&
      canPlay(selectedPlayer, row.slotId);
    const hasGame = p ? Boolean(data.proSchedule[p.proTeamId]?.[sp]?.length) : false;
    const full = p ? playersById.get(p.playerId) : undefined;
    return (
      <div
        key={row.key}
        data-row={row.key}
        role="button"
        tabIndex={0}
        onClick={() => tapRow(row)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') tapRow(row);
        }}
        className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${
          p && p.playerId === selected
            ? 'border-orange-500 bg-orange-500/15'
            : isTarget
              ? 'border-emerald-500/60 bg-emerald-500/10'
              : 'border-slate-800 bg-[#0E1420]'
        }`}
      >
        <span className="w-11 shrink-0 rounded bg-slate-800 py-1 text-center text-xs font-bold text-orange-300">
          {slotName(row.slotId)}
        </span>
        {p ? (
          <>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-slate-100">{p.name}</span>
                {p.injuryStatus !== 'ACTIVE' && (
                  <span className="shrink-0 rounded bg-rose-500/20 px-1.5 text-[11px] font-semibold text-rose-300">
                    {p.injuryStatus.replace(/_/g, ' ')}
                  </span>
                )}
                {changed.has(p.playerId) && (
                  <span className="shrink-0 text-[11px] font-semibold text-amber-300">
                    was {slotName(p.slotId)}
                  </span>
                )}
              </div>
              <div className={`text-xs ${hasGame ? 'text-slate-400' : 'text-slate-500'}`}>
                {PRO_TEAM_MAP[p.proTeamId] ?? 'FA'} · {opponent(p)}
              </div>
            </div>
            {full && (
              <span className="shrink-0 text-sm tabular-nums text-slate-300">
                {(data.settings.isPointsLeague ? full.blendedFPG : full.zScoreTotal).toFixed(1)}
              </span>
            )}
            {lock ? (
              <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-label={lock} />
            ) : (
              <span
                className="-my-2 -mr-3 flex h-14 w-11 shrink-0 cursor-grab touch-none items-center justify-center text-slate-500"
                aria-hidden
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  dragId.current = p.playerId;
                  setSelected(p.playerId);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerUp={(e) => dropAt(e.clientX, e.clientY)}
                onPointerCancel={() => {
                  dragId.current = null;
                  setSelected(null);
                }}
              >
                <GripVertical className="h-5 w-5" />
              </span>
            )}
          </>
        ) : (
          <span className="text-sm italic text-slate-500">
            {row.slotId === BENCH_SLOT_ID ? 'Move to bench' : 'Empty'}
          </span>
        )}
      </div>
    );
  };

  const button =
    'flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 bg-[#121824] px-4 text-sm font-semibold text-slate-200 disabled:opacity-40';

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto">
        {days.map((d) => (
          <button
            key={d}
            onClick={() => setSp(d)}
            className={`min-h-11 shrink-0 rounded-lg border px-4 text-sm font-semibold ${
              d === sp
                ? 'border-orange-500 bg-orange-500/15 text-orange-300'
                : 'border-slate-800 bg-[#121824] text-slate-300'
            }`}
          >
            {formatScoringPeriodDate(d, data.proSchedule, spNow)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className={button} disabled={!day || busy} onClick={optimizeSelected}>
          <Sparkles className="h-4 w-4 text-emerald-400" /> Optimize this day
        </button>
        <button className={button} disabled={busy} onClick={planWeek}>
          <Sparkles className="h-4 w-4 text-emerald-400" /> Auto-set rest of week
        </button>
        <button className={button} disabled={busy} onClick={() => reload(sp)}>
          <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Reload
        </button>
        <button
          className={button}
          disabled={!diff?.moves.length}
          onClick={() => setDrafts((prev) => ({ ...prev, [sp]: {} }))}
        >
          <Undo2 className="h-4 w-4" /> Undo changes
        </button>
        <button
          className="ml-auto flex min-h-11 items-center gap-2 rounded-lg bg-orange-500 px-5 text-sm font-bold text-slate-950 disabled:opacity-40"
          disabled={!day || !diff?.moves.length || busy}
          onClick={() => day && diff && setPlan([{ day, diff }])}
        >
          <ArrowLeftRight className="h-4 w-4" />
          {diff?.moves.length
            ? `Review ${diff.moves.length} ${diff.moves.length === 1 ? 'move' : 'moves'}`
            : 'No changes'}
        </button>
      </div>

      {(message || diff?.problems[0]) && (
        <p
          role="status"
          className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200"
        >
          {message || diff?.problems[0]}
        </p>
      )}

      {day ? (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-slate-200">Starters</h2>
            {rows.starters.map(renderRow)}
          </section>
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-slate-200">Bench</h2>
            {rows.bench.map(renderRow)}
            {rows.ir.length > 0 && (
              <>
                <h2 className="pt-2 text-sm font-bold text-slate-200">Injured reserve</h2>
                {rows.ir.map(renderRow)}
              </>
            )}
          </section>
        </div>
      ) : (
        !message && <p className="p-6 text-sm text-slate-400">Loading your ESPN lineup...</p>
      )}

      {plan && (
        <LineupConfirmModal
          days={plan}
          data={data}
          memberId={me.memberId}
          onClose={(sentDays) => {
            setPlan(null);
            if (sentDays.length === 0) return;
            for (const d of sentDays) if (d !== sp) setRosters(({ [d]: _, ...rest }) => rest);
            void reload(sp);
            onSaved();
          }}
        />
      )}
    </div>
  );
};
