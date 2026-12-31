import { RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRO_TEAM_MAP } from '../../../shared/src/constants';
import {
  fetchLiveMatchup,
  fetchOnCourt,
  toLiveMatchupContext,
  type LiveGame,
  type LiveMatchup,
  type LivePlayer,
  type LiveSide,
} from '../../../shared/src/live/liveMatchup';
import type {
  LiveMatchupContext,
  MatchupSimulationResult,
  NormalizedLeagueData,
  NormalizedPlayer,
} from '../../../shared/src/types';
import { slotName } from '../../../shared/src/write/lineupPlan';
import { WavyProgressBar } from './WavyProgressBar';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  matchup: MatchupSimulationResult;
  onInspectPlayer: (playerId: number) => void;
  onLiveContext?: (ctx: LiveMatchupContext) => void;
}

const INTERVAL_KEY = 'courtedge_live_interval_v1';
const INTERVALS = [
  [0, 'Manual'],
  [30, 'Every 30s'],
  [60, 'Every 60s'],
  [120, 'Every 2 min'],
] as const;
/** With no game in progress there is little to update, so check rarely whatever the setting. */
const IDLE_SECONDS = 300;
const ON_COURT_SECONDS = 60;

const STAT_COLUMNS = [
  ['40', 'MIN'],
  ['0', 'PTS'],
  ['6', 'REB'],
  ['3', 'AST'],
  ['2', 'STL'],
  ['1', 'BLK'],
  ['11', 'TO'],
] as const;

export const LiveGameDayView: React.FC<Props> = ({
  data,
  teamId,
  matchup,
  onInspectPlayer,
  onLiveContext,
}) => {
  const [live, setLive] = useState<LiveMatchup | null>(null);
  const [onCourt, setOnCourt] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(0);
  const [seconds, setSeconds] = useState<number>(() => {
    const saved = localStorage.getItem(INTERVAL_KEY);
    return saved === null ? 60 : Number(saved);
  });
  const [visible, setVisible] = useState(!document.hidden);
  const lastOnCourt = useRef(0);
  const inFlight = useRef(false);

  const playersById = useMemo(
    () => new Map<number, NormalizedPlayer>(data.teams.flatMap((t) => t.roster.map((p) => [p.id, p] as const))),
    [data]
  );

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const next = await fetchLiveMatchup(data, teamId, playersById);
      setLive(next);
      onLiveContext?.(toLiveMatchupContext(next));
      setFailures(0);
      const watched = [...next.me.players, ...(next.opponent?.players ?? [])]
        .filter((p) => p.isStarter && p.game?.statusState === 'in')
        .map((p) => p.game!.id);
      if (watched.length === 0) {
        setOnCourt(new Set());
      } else if (Date.now() - lastOnCourt.current >= ON_COURT_SECONDS * 1000) {
        lastOnCourt.current = Date.now();
        setOnCourt(await fetchOnCourt([...new Set(watched)]));
      }
    } catch {
      setFailures((n) => n + 1);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [data, teamId, playersById, onLiveContext]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  const anyLive = live?.games.some((g) => g.statusState === 'in') ?? false;
  useEffect(() => {
    if (!seconds || !visible) return;
    // Back off after errors so an ESPN outage isn't hammered.
    const base = anyLive ? seconds : Math.max(seconds, IDLE_SECONDS);
    const wait = Math.min(base * 2 ** failures, 600) * 1000;
    const due = live ? Math.max(1000, live.fetchedAt + wait - Date.now()) : wait;
    const t = setTimeout(() => void refresh(), failures ? wait : due);
    return () => clearTimeout(t);
  }, [seconds, visible, anyLive, live, failures, refresh]);

  if (!live) {
    return (
      <div className="p-6 text-sm text-[#5B616E]">
        {failures ? (
          <>
            <p>Couldn't load live scores from ESPN.</p>
            <button onClick={refresh} className="mt-3 min-h-11 rounded-lg bg-[#EFECE5] px-4 font-semibold text-[#16181D]">
              Try again
            </button>
          </>
        ) : (
          'Loading live scores...'
        )}
      </div>
    );
  }

  const isPoints = data.settings.isPointsLeague;
  const teamName = (id: number) => data.teams.find((t) => t.id === id)?.name ?? `Team ${id}`;
  // Week so far + what today's starters should still add + the simulator's remaining days.
  const pace = (side: LiveSide, future: number) =>
    side.weekTotal - side.todayTotal + Math.max(side.projectedToday, side.todayTotal) + future;
  const myPace = pace(live.me, matchup.myFutureDaysProj);
  const oppPace = live.opponent ? pace(live.opponent, matchup.oppFutureDaysProj) : 0;
  const margin = live.opponent ? live.me.weekTotal - live.opponent.weekTotal : 0;

  return (
    <div className="space-y-4">
      <section className="ce-card p-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <Score side={live.me} name={teamName(live.me.teamId)} pace={isPoints ? myPace : null} leading={margin > 0} />
          <div className="text-center text-sm text-[#5B616E]">
            {live.opponent && isPoints ? (
              <span className={`text-lg font-bold tabular-nums ${margin >= 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'}`}>
                {margin >= 0 ? '+' : ''}
                {margin.toFixed(1)}
              </span>
            ) : (
              'vs'
            )}
          </div>
          {live.opponent ? (
            <Score side={live.opponent} name={teamName(live.opponent.teamId)} pace={isPoints ? oppPace : null} leading={margin < 0} right />
          ) : (
            <p className="text-right text-[#5B616E]">Bye week</p>
          )}
        </div>
        {live.opponent && !matchup.isBye && (
          <div className="mt-4 pt-3 border-t border-black/[0.06]">
            <WavyProgressBar
              percent={Math.round(matchup.winProb * 100)}
              leftLabel={`Live Win Odds: ${Math.round(matchup.winProb * 100)}%`}
              rightLabel={`Proj ${matchup.myProjectedScore} – ${matchup.oppProjectedScore}`}
            />
          </div>
        )}
        {live.categories.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {live.categories.map((c) => (
              <div key={c.statId} className="min-w-20 flex-1 rounded-lg bg-[#F6F5F0] px-2 py-1.5 text-center text-sm tabular-nums">
                <div className="text-xs text-[#5B616E]">{c.label}</div>
                <span className={c.leader === 'mine' ? 'font-bold text-[#1B6B4A]' : 'text-[#3F4552]'}>{formatStat(c.mine)}</span>
                <span className="text-[#5B616E]"> / </span>
                <span className={c.leader === 'theirs' ? 'font-bold text-[#C62839]' : 'text-[#3F4552]'}>{formatStat(c.theirs)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex items-center gap-2 text-sm text-[#5B616E] sm:gap-3">
        <span role="status">
          Updated {new Date(live.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
          {failures > 0 && <span className="text-[#9A5B0A]"> · Update failed, retrying</span>}
        </span>
        <label className="ml-auto flex items-center gap-2">
          <span className="hidden sm:inline">Refresh</span>
          <select
            aria-label="How often to refresh"
            value={seconds}
            onChange={(e) => {
              setSeconds(Number(e.target.value));
              localStorage.setItem(INTERVAL_KEY, e.target.value);
            }}
            className="min-h-11 rounded-lg ce-card px-3 font-semibold text-[#16181D]"
          >
            {INTERVALS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <button
          onClick={refresh}
          disabled={busy}
          aria-label="Refresh live scores"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ce-card text-[#23262F]"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {live.games.length === 0 && <p className="text-sm text-[#5B616E]">No NBA games today.</p>}
        {live.games.map((g) => (
          <GameCard key={g.id} game={g} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Roster side={live.me} name={teamName(live.me.teamId)} onCourt={onCourt} onInspect={onInspectPlayer} />
        {live.opponent && (
          <Roster side={live.opponent} name={teamName(live.opponent.teamId)} onCourt={onCourt} onInspect={onInspectPlayer} />
        )}
      </div>
    </div>
  );
};

const formatStat = (v: number) => (v > 0 && v < 1 ? v.toFixed(3) : String(Math.round(v * 10) / 10));

const Score: React.FC<{ side: LiveSide; name: string; pace: number | null; leading: boolean; right?: boolean }> = ({
  side,
  name,
  pace,
  leading,
  right,
}) => (
  <div className={`min-w-0 ${right ? 'text-right' : ''}`}>
    <div className="ce-serif truncate text-base font-semibold text-[#3F4552]">{name}</div>
    <div className={`ce-serif text-4xl font-bold tabular-nums ${leading ? 'text-[#16181D]' : 'text-[#5B616E]'}`}>
      {side.weekTotal.toFixed(1)}
    </div>
    <div className="text-sm text-[#5B616E] tabular-nums">
      Today {side.todayTotal.toFixed(1)}
      {pace !== null && ` · On pace for ${pace.toFixed(0)}`}
    </div>
    <div className="text-sm text-[#5B616E]">
      {side.startersLive > 0 && <span className="text-[#1B6B4A]">{side.startersLive} playing now · </span>}
      {side.startersToPlay} still to play
    </div>
  </div>
);

const GameCard: React.FC<{ game: LiveGame }> = ({ game }) => {
  const live = game.statusState === 'in';
  return (
    <div className={`w-36 shrink-0 rounded-lg border px-3 py-2 text-sm ${live ? 'border-[#1B6B4A]/25 bg-[#ECF7F1]' : 'border-black/[0.08] bg-white'}`}>
      {(
        [
          [game.awayAbbrev, game.awayScore],
          [game.homeAbbrev, game.homeScore],
        ] as const
      ).map(([team, score]) => (
        <div key={team} className="flex justify-between font-semibold text-[#23262F] tabular-nums">
          <span>{team}</span>
          <span>{game.statusState === 'pre' ? '' : score}</span>
        </div>
      ))}
      <div className={`mt-1 truncate text-xs ${live ? 'text-[#1B6B4A]' : 'text-[#5B616E]'}`}>{game.statusDetail}</div>
    </div>
  );
};

const Roster: React.FC<{
  side: LiveSide;
  name: string;
  onCourt: Set<number>;
  onInspect: (playerId: number) => void;
}> = ({ side, name, onCourt, onInspect }) => {
  const row = (p: LivePlayer) => {
    const hasStats = Object.keys(p.stats).length > 0;
    return (
      <tr key={p.id} className={p.isStarter ? '' : 'opacity-60'}>
        <td className="py-1.5 pr-2 text-xs font-bold text-[#B3401D]">{slotName(p.slotId)}</td>
        <td className="max-w-0 py-1.5 pr-2">
          <button onClick={() => onInspect(p.id)} className="block min-h-11 w-full text-left">
            <span className="block truncate font-semibold text-[#16181D]">
              {p.name}
              {p.game?.statusState === 'in' && onCourt.has(p.id) && (
                <span className="ml-2 rounded bg-[#ECF7F1] px-1.5 text-xs text-[#1B6B4A]">On court</span>
              )}
            </span>
            <span className="block truncate text-xs text-[#5B616E]">
              {PRO_TEAM_MAP[p.proTeamId] ?? 'FA'} · {p.game ? p.game.statusDetail : 'No game'}
              {p.injuryStatus !== 'ACTIVE' && ` · ${p.injuryStatus.replace(/_/g, ' ')}`}
            </span>
            {hasStats && (
              <span className="block text-xs text-[#3F4552] sm:hidden">
                {STAT_COLUMNS.map(([id, label]) => `${Math.round(p.stats[id] ?? 0)} ${label}`).join(' · ')}
              </span>
            )}
          </button>
        </td>
        {STAT_COLUMNS.map(([id]) => (
          <td key={id} className="hidden px-1 py-1.5 text-right text-[#3F4552] sm:table-cell">
            {hasStats ? Math.round(p.stats[id] ?? 0) : ''}
          </td>
        ))}
        <td className="py-1.5 pl-2 text-right text-base font-bold text-[#16181D]">
          {hasStats || p.game?.statusState === 'in' ? p.points.toFixed(1) : '–'}
        </td>
      </tr>
    );
  };
  return (
    <section className="ce-card p-4">
      <h2 className="mb-2 truncate text-base font-bold text-[#16181D]">{name}</h2>
      <table className="w-full table-auto text-sm tabular-nums">
        <thead>
          <tr className="text-xs text-[#5B616E]">
            <th className="w-9" />
            <th className="w-full text-left font-medium">Player</th>
            {STAT_COLUMNS.map(([id, label]) => (
              <th key={id} className="hidden px-1 text-right font-medium sm:table-cell">{label}</th>
            ))}
            <th className="pl-2 text-right font-medium">FP</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.06]">
          {side.players.map(row)}
        </tbody>
      </table>
    </section>
  );
};
