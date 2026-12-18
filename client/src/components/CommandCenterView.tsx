import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Flame,
  GitCompare,
  Radio,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type {
  LineupAuditResult,
  MatchupSimulationResult,
  NormalizedLeagueData,
  PlayoffScheduleReport,
  StreamingPlanResult,
} from '../../../shared/src/types';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  audit: LineupAuditResult;
  matchup: MatchupSimulationResult;
  streaming: StreamingPlanResult;
  playoffReport: PlayoffScheduleReport;
  comparePlayerIds: number[];
  onNavigate: (tab: 'matchup' | 'streaming' | 'trade' | 'playoffs') => void;
  onSimulateAdd: (playerId: number) => void;
  onInspectPlayer: (playerId: number) => void;
  onToggleCompare: (playerId: number) => void;
}

export const CommandCenterView: React.FC<Props> = ({
  data,
  teamId,
  audit,
  matchup,
  streaming,
  playoffReport,
  comparePlayerIds,
  onNavigate,
  onSimulateAdd,
  onInspectPlayer,
  onToggleCompare,
}) => {
  const [rosterSort, setRosterSort] = useState<'blended' | 'season' | 'l7' | 'l15' | 'mpg' | 'stocks' | 'po'>('blended');
  const team = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const isPoints = data.settings.isPointsLeague;
  const unit = isPoints ? 'FP' : 'Z';
  const winPct = Math.round(matchup.winProb * 100);
  const poMap = useMemo(
    () => new Map(playoffReport.nbaTeams.map((t) => [t.proTeamId, t.totalPlayoffGames])),
    [playoffReport]
  );

  const sortedRoster = useMemo(() => {
    return [...team.roster].sort((a, b) => {
      if (rosterSort === 'season') return b.seasonFPG - a.seasonFPG;
      if (rosterSort === 'l7') return b.last7FPG - a.last7FPG;
      if (rosterSort === 'l15') return b.last15FPG - a.last15FPG;
      if (rosterSort === 'mpg') return (b.splits.blended['40'] ?? 0) - (a.splits.blended['40'] ?? 0);
      if (rosterSort === 'stocks') {
        return (
          (b.splits.blended['2'] ?? 0) +
          (b.splits.blended['1'] ?? 0) -
          ((a.splits.blended['2'] ?? 0) + (a.splits.blended['1'] ?? 0))
        );
      }
      if (rosterSort === 'po') return (poMap.get(b.proTeamId) ?? 0) - (poMap.get(a.proTeamId) ?? 0);
      return b.blendedFPG - a.blendedFPG;
    });
  }, [team.roster, rosterSort, poMap]);

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Week {data.currentMatchupPeriod} Win Prob</span>
            <TrendingUp className="h-4 w-4 text-orange-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-3xl font-bold ${
                winPct >= 55
                  ? 'text-emerald-400'
                  : winPct >= 45
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {winPct}%
            </span>
            <span className="text-xs text-slate-400">
              vs {matchup.oppTeamName}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">
            Now: <strong className="text-slate-200">{matchup.myCurrentScore}–{matchup.oppCurrentScore}</strong> · Proj:{' '}
            <strong className="text-orange-300">{matchup.myProjectedScore}–{matchup.oppProjectedScore}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Remaining Starts</span>
            <Flame className="h-4 w-4 text-orange-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-slate-100">
              {matchup.myRemainingStarts}
            </span>
            <span className="text-xs text-slate-400">
              vs {matchup.oppRemainingStarts} opp
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">
            Wasted bench games:{' '}
            <strong className="text-amber-400">{matchup.myWastedBenchGames}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Today&apos;s Lineup Edge</span>
            <Sparkles className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-3xl font-bold ${
                audit.potentialGain > 0.5 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {audit.potentialGain > 0.5 ? `+${audit.potentialGain.toFixed(1)}` : 'OPTIMAL'}
            </span>
            {audit.potentialGain > 0.5 && (
              <span className="text-xs text-slate-400">{unit} available</span>
            )}
          </div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">
            {audit.optimal.activeStartsCount}/{data.settings.activeSlots.length} active slots filled today
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
            <span>Weekly Adds Left</span>
            <ArrowRightLeft className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-slate-100">
              {team.remainingAcquisitionsThisWeek === -1
                ? '∞'
                : team.remainingAcquisitionsThisWeek}
            </span>
            <span className="text-xs text-slate-400">
              ({team.acquisitionsUsedThisWeek} used)
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {data.settings.matchupLimitPerScoringPeriod
              ? `${data.settings.matchupAcquisitionLimit}/day limit`
              : data.settings.matchupAcquisitionLimit > 0
                ? `${data.settings.matchupAcquisitionLimit}/week limit`
                : 'No weekly cap'}
          </div>
        </div>
      </div>

      {/* Urgent Alerts Banner */}
      {audit.alerts.length > 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Actionable Daily Alerts ({audit.alerts.length})
          </h2>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {audit.alerts.map((alert) => {
              const badgeCls =
                alert.severity === 'CRITICAL'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  : alert.severity === 'OPTIMIZE'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : alert.severity === 'OPPORTUNITY'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-sky-500/40 bg-sky-500/10 text-sky-300';
              return (
                <div
                  key={alert.id}
                  className={`rounded-lg border p-3 ${badgeCls}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider">
                      {alert.severity}
                    </span>
                    {alert.impactValue !== undefined && (
                      <span className="tabular-nums text-xs font-semibold">
                        +{alert.impactValue} {unit}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-100">
                    {alert.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-300/90">
                    {alert.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <strong>Lineup is clean for Day {audit.scoringPeriodId}.</strong> No injured starters or bench leaks detected.
          </div>
        </div>
      )}

      {/* Main Split: Optimal Lineup vs Top Streamers */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Today's Optimal Lineup */}
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                Today&apos;s Optimal Lineup (Day {audit.scoringPeriodId})
              </h2>
              <p className="text-xs text-slate-400">
                Exact bipartite slot matching · Projected{' '}
                <strong className="text-orange-400 tabular-nums">
                  {audit.optimalProjectedValue.toFixed(1)} {unit}
                </strong>
              </p>
            </div>
            <button
              onClick={() => onNavigate('matchup')}
              className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-orange-500/50 hover:text-orange-300"
            >
              Open Matchup Sim →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2">Slot</th>
                  <th className="py-2 pr-2">Player</th>
                  <th className="py-2 pr-2">NBA</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 text-right">Proj {unit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {audit.optimal.assignments.map((slot, idx) => (
                  <tr key={`${slot.slotId}-${idx}`} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-2">
                      <span className="inline-block w-10 rounded bg-slate-800 px-1.5 py-0.5 text-center font-bold text-orange-300">
                        {slot.slotLabel}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 font-medium text-slate-100">
                      {slot.player ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => onInspectPlayer(slot.player!.id)}
                            className="hover:text-orange-300"
                          >
                            {slot.player.fullName}
                          </button>
                          {audit.b2bPlayerIds.includes(slot.player.id) && (
                            <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[10px] font-semibold text-amber-300">
                              B2B
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="italic text-slate-500">
                          Open slot — prime streaming spot!
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-slate-400">
                      {slot.player?.proTeamAbbrev ?? '—'}
                    </td>
                    <td className="py-2.5 pr-2">
                      {slot.player ? (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            slot.player.injuryStatus === 'ACTIVE'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {slot.player.injuryStatus}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-slate-100">
                      {slot.player ? slot.dailyValue.toFixed(1) : '0.0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {audit.optimal.benchedWithGame.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-200/90">
              <strong>Bench overflow today:</strong>{' '}
              {audit.optimal.benchedWithGame.map((p) => p.fullName).join(', ')} (playing, but slots full).
            </div>
          )}
        </div>

        {/* Top 3 Immediate Streamers */}
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                Top Streaming Moves Right Now
              </h2>
              <p className="text-xs text-slate-400">
                Filtered by your actual open starting slots this week
              </p>
            </div>
            <button
              onClick={() => onNavigate('streaming')}
              className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-orange-500/50 hover:text-orange-300"
            >
              Full Waiver Lab →
            </button>
          </div>

          <div className="space-y-2.5">
            {streaming.rankedFreeAgents.slice(0, 4).map((cand, i) => (
              <div
                key={cand.player.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] p-3 hover:border-slate-700"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-orange-500/20 text-[11px] font-bold text-orange-300">
                      {i + 1}
                    </span>
                    <button
                      onClick={() => onInspectPlayer(cand.player.id)}
                      className="font-semibold text-slate-100 hover:text-orange-300"
                    >
                      {cand.player.fullName}
                    </button>
                    <span className="text-xs text-slate-400">
                      {cand.player.position} · {cand.player.proTeamAbbrev}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{cand.reason}</p>
                </div>
                <div className="text-right">
                  <div className="tabular-nums text-sm font-bold text-emerald-400">
                    +{cand.projectedWeeklyImpact.toFixed(1)} {unit}
                  </div>
                  <button
                    onClick={() => onSimulateAdd(cand.player.id)}
                    className="mt-1 rounded bg-orange-500/20 px-2 py-0.5 text-[11px] font-medium text-orange-300 hover:bg-orange-500/30"
                  >
                    Simulate Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Full Sortable Roster Stats Table */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Full Roster Analytics ({team.name})
            </h2>
            <p className="text-xs text-slate-400">
              Click any player for 5-window stat splits, 14-day schedule, and scouting notes
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-400">Sort:</span>
            <select
              value={rosterSort}
              onChange={(e) => setRosterSort(e.target.value as any)}
              className="rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 text-xs text-slate-200"
            >
              <option value="blended">Blended FP/G</option>
              <option value="season">Season FP/G</option>
              <option value="l15">Last 15 FP/G</option>
              <option value="l7">Last 7 FP/G</option>
              <option value="mpg">Minutes (MPG)</option>
              <option value="stocks">Stocks (STL+BLK)</option>
              <option value="po">Playoff Games</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-2">Player</th>
                <th className="py-2 px-2">Pos / NBA</th>
                <th className="py-2 px-2 text-right text-orange-300">Blended</th>
                <th className="py-2 px-2 text-right">Season</th>
                <th className="py-2 px-2 text-right">L15</th>
                <th className="py-2 px-2 text-right">L7</th>
                <th className="py-2 px-2 text-right">MPG</th>
                <th className="py-2 px-2 text-right text-emerald-300">STL+BLK</th>
                <th className="py-2 px-2 text-right">FG% / FT%</th>
                <th className="py-2 px-2 text-right">PO G</th>
                <th className="py-2 pl-2 text-right">Cmp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sortedRoster.map((p) => {
                const stocks = (p.splits.blended['2'] ?? 0) + (p.splits.blended['1'] ?? 0);
                const fg = ((p.splits.blended['19'] ?? 0) * 100).toFixed(0);
                const ft = ((p.splits.blended['20'] ?? 0) * 100).toFixed(0);
                const compared = comparePlayerIds.includes(p.id);
                return (
                  <tr key={p.id} className="hover:bg-slate-800/30">
                    <td className="py-2 pr-2 font-semibold text-slate-100">
                      <button
                        onClick={() => onInspectPlayer(p.id)}
                        className="hover:text-orange-300"
                      >
                        {p.fullName}
                      </button>
                      {p.injuryStatus !== 'ACTIVE' && (
                        <span className="ml-1.5 rounded bg-amber-500/20 px-1 text-[10px] text-amber-300">
                          {p.injuryStatus}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-slate-400">
                      {p.position} · {p.proTeamAbbrev}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-orange-300">
                      {p.blendedFPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      {p.seasonFPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      {p.last15FPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      {p.last7FPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      {(p.splits.blended['40'] ?? 0).toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right font-semibold text-emerald-300">
                      {stocks.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-400">
                      {fg}% / {ft}%
                    </td>
                    <td className="py-2 px-2 text-right text-slate-200">
                      {poMap.get(p.proTeamId) ?? 0}g
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <button
                        onClick={() => onToggleCompare(p.id)}
                        className={`rounded p-1 ${
                          compared
                            ? 'bg-sky-500/25 text-sky-300'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                        title="Toggle Compare"
                      >
                        <GitCompare className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live NBA Scoreboard Ticker */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Radio className="h-3.5 w-3.5 text-emerald-400" />
          Today&apos;s NBA Scoreboard ({data.scoreboard.length} games)
        </div>
        {data.scoreboard.length === 0 ? (
          <p className="text-xs text-slate-500">No NBA games scheduled today.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {data.scoreboard.map((g) => (
              <div
                key={g.id}
                className="rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-400">
                  <span
                    className={
                      g.statusState === 'in'
                        ? 'text-emerald-400'
                        : g.statusState === 'post'
                          ? 'text-slate-400'
                          : 'text-orange-300'
                    }
                  >
                    {g.statusDetail}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between font-semibold text-slate-200 tabular-nums">
                  <span>{g.awayAbbrev}</span>
                  <span>{g.awayScore}</span>
                </div>
                <div className="flex items-center justify-between font-semibold text-slate-200 tabular-nums">
                  <span>{g.homeAbbrev}</span>
                  <span>{g.homeScore}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
