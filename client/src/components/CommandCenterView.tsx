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
        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Week {data.currentMatchupPeriod} Win Prob</span>
            <TrendingUp className="h-4 w-4 text-[#B3401D]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-3xl font-bold ${
                winPct >= 55
                  ? 'text-[#1B6B4A]'
                  : winPct >= 45
                    ? 'text-[#9A5B0A]'
                    : 'text-[#C62839]'
              }`}
            >
              {winPct}%
            </span>
            <span className="text-xs text-[#5B616E]">
              vs {matchup.oppTeamName}
            </span>
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            Now: <strong className="text-[#23262F]">{matchup.myCurrentScore}–{matchup.oppCurrentScore}</strong> · Proj:{' '}
            <strong className="text-[#B3401D]">{matchup.myProjectedScore}–{matchup.oppProjectedScore}</strong>
          </div>
        </div>

        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Remaining Starts</span>
            <Flame className="h-4 w-4 text-[#B3401D]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-[#16181D]">
              {matchup.myRemainingStarts}
            </span>
            <span className="text-xs text-[#5B616E]">
              vs {matchup.oppRemainingStarts} opp
            </span>
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            Wasted bench games:{' '}
            <strong className="text-[#9A5B0A]">{matchup.myWastedBenchGames}</strong>
          </div>
        </div>

        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Today&apos;s Lineup Edge</span>
            <Sparkles className="h-4 w-4 text-[#1B6B4A]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-3xl font-bold ${
                audit.potentialGain > 0.5 ? 'text-[#9A5B0A]' : 'text-[#1B6B4A]'
              }`}
            >
              {audit.potentialGain > 0.5 ? `+${audit.potentialGain.toFixed(1)}` : 'OPTIMAL'}
            </span>
            {audit.potentialGain > 0.5 && (
              <span className="text-xs text-[#5B616E]">{unit} available</span>
            )}
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            {audit.optimal.activeStartsCount}/{data.settings.activeSlots.length} active slots filled today
          </div>
        </div>

        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Weekly Adds Left</span>
            <ArrowRightLeft className="h-4 w-4 text-[#0E7490]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-[#16181D]">
              {team.remainingAcquisitionsThisWeek === -1
                ? '∞'
                : team.remainingAcquisitionsThisWeek}
            </span>
            <span className="text-xs text-[#5B616E]">
              ({team.acquisitionsUsedThisWeek} used)
            </span>
          </div>
          <div className="mt-2 text-xs text-[#5B616E]">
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
        <div className="ce-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
            <AlertTriangle className="h-4 w-4 text-[#9A5B0A]" />
            Actionable Daily Alerts ({audit.alerts.length})
          </h2>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {audit.alerts.map((alert) => {
              const badgeCls =
                alert.severity === 'CRITICAL'
                  ? 'border-[#C62839]/25 bg-[#FDEEEF] text-[#C62839]'
                  : alert.severity === 'OPTIMIZE'
                    ? 'border-[#A16207]/25 bg-[#FEF7E6] text-[#9A5B0A]'
                    : alert.severity === 'OPPORTUNITY'
                      ? 'border-[#1B6B4A]/25 bg-[#ECF7F1] text-[#1B6B4A]'
                      : 'border-[#2557A7]/25 bg-[#EEF4FC] text-[#2557A7]';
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
                  <p className="mt-1 text-sm font-semibold text-[#16181D]">
                    {alert.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#3F4552]/90">
                    {alert.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-[#1B6B4A]/25 bg-[#ECF7F1] p-4 text-[#1B6B4A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <strong>Lineup is clean for Day {audit.scoringPeriodId}.</strong> No injured starters or bench leaks detected.
          </div>
        </div>
      )}

      {/* Main Split: Optimal Lineup vs Top Streamers */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Today's Optimal Lineup */}
        <div className="ce-card p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
                Today&apos;s Optimal Lineup (Day {audit.scoringPeriodId})
              </h2>
              <p className="text-xs text-[#5B616E]">
                Exact bipartite slot matching · Projected{' '}
                <strong className="text-[#B3401D] tabular-nums">
                  {audit.optimalProjectedValue.toFixed(1)} {unit}
                </strong>
              </p>
            </div>
            <button
              onClick={() => onNavigate('matchup')}
              className="rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 text-xs font-medium text-[#23262F] hover:border-[#C84B24]/25 hover:text-[#B3401D]"
            >
              Open Matchup Sim →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-black/[0.08] text-[#5B616E]">
                  <th className="py-2 pr-2">Slot</th>
                  <th className="py-2 pr-2">Player</th>
                  <th className="py-2 pr-2">NBA</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 text-right">Proj {unit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {audit.optimal.assignments.map((slot, idx) => (
                  <tr key={`${slot.slotId}-${idx}`} className="hover:bg-[#EFECE5]">
                    <td className="py-2.5 pr-2">
                      <span className="inline-block w-10 rounded bg-[#EFECE5] px-1.5 py-0.5 text-center font-bold text-[#B3401D]">
                        {slot.slotLabel}
                      </span>
                    </td>
                    <td className="py-2.5 pr-2 font-medium text-[#16181D]">
                      {slot.player ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => onInspectPlayer(slot.player!.id)}
                            className="hover:text-[#B3401D]"
                          >
                            {slot.player.fullName}
                          </button>
                          {audit.b2bPlayerIds.includes(slot.player.id) && (
                            <span className="rounded bg-[#FEF7E6] px-1 py-0.5 text-[10px] font-semibold text-[#9A5B0A]">
                              B2B
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="italic text-[#5B616E]">
                          Open slot — prime streaming spot!
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-[#5B616E]">
                      {slot.player?.proTeamAbbrev ?? '—'}
                    </td>
                    <td className="py-2.5 pr-2">
                      {slot.player ? (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            slot.player.injuryStatus === 'ACTIVE'
                              ? 'bg-[#ECF7F1] text-[#1B6B4A]'
                              : 'bg-[#FEF7E6] text-[#9A5B0A]'
                          }`}
                        >
                          {slot.player.injuryStatus}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-[#16181D]">
                      {slot.player ? slot.dailyValue.toFixed(1) : '0.0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {audit.optimal.benchedWithGame.length > 0 && (
            <div className="mt-3 rounded-lg border border-[#A16207]/25 bg-[#FEF7E6] px-3 py-2 text-xs text-[#9A5B0A]">
              <strong>Bench overflow today:</strong>{' '}
              {audit.optimal.benchedWithGame.map((p) => p.fullName).join(', ')} (playing, but slots full).
            </div>
          )}
        </div>

        {/* Top 3 Immediate Streamers */}
        <div className="ce-card p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
                Top Streaming Moves Right Now
              </h2>
              <p className="text-xs text-[#5B616E]">
                Filtered by your actual open starting slots this week
              </p>
            </div>
            <button
              onClick={() => onNavigate('streaming')}
              className="rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 text-xs font-medium text-[#23262F] hover:border-[#C84B24]/25 hover:text-[#B3401D]"
            >
              Full Waiver Lab →
            </button>
          </div>

          <div className="space-y-2.5">
            {streaming.rankedFreeAgents.slice(0, 4).map((cand, i) => (
              <div
                key={cand.player.id}
                className="flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3 hover:border-black/[0.08]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FDF1EC] text-[11px] font-bold text-[#B3401D]">
                      {i + 1}
                    </span>
                    <button
                      onClick={() => onInspectPlayer(cand.player.id)}
                      className="font-semibold text-[#16181D] hover:text-[#B3401D]"
                    >
                      {cand.player.fullName}
                    </button>
                    <span className="text-xs text-[#5B616E]">
                      {cand.player.position} · {cand.player.proTeamAbbrev}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#5B616E]">{cand.reason}</p>
                </div>
                <div className="text-right">
                  <div className="tabular-nums text-sm font-bold text-[#1B6B4A]">
                    +{cand.projectedWeeklyImpact.toFixed(1)} {unit}
                  </div>
                  <button
                    onClick={() => onSimulateAdd(cand.player.id)}
                    className="mt-1 rounded bg-[#FDF1EC] px-2 py-0.5 text-[11px] font-medium text-[#B3401D] hover:bg-[#C84B24]/30"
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
      <div className="ce-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
              Full Roster Analytics ({team.name})
            </h2>
            <p className="text-xs text-[#5B616E]">
              Click any player for 5-window stat splits, 14-day schedule, and scouting notes
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[#5B616E]">Sort:</span>
            <select
              value={rosterSort}
              onChange={(e) => setRosterSort(e.target.value as any)}
              className="rounded border border-black/[0.09] bg-white px-2 py-1 text-xs text-[#23262F]"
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
              <tr className="border-b border-black/[0.08] text-[#5B616E]">
                <th className="py-2 pr-2">Player</th>
                <th className="py-2 px-2">Pos / NBA</th>
                <th className="py-2 px-2 text-right text-[#B3401D]">Blended</th>
                <th className="py-2 px-2 text-right">Season</th>
                <th className="py-2 px-2 text-right">L15</th>
                <th className="py-2 px-2 text-right">L7</th>
                <th className="py-2 px-2 text-right">MPG</th>
                <th className="py-2 px-2 text-right text-[#1B6B4A]">STL+BLK</th>
                <th className="py-2 px-2 text-right">FG% / FT%</th>
                <th className="py-2 px-2 text-right">PO G</th>
                <th className="py-2 pl-2 text-right">Cmp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {sortedRoster.map((p) => {
                const stocks = (p.splits.blended['2'] ?? 0) + (p.splits.blended['1'] ?? 0);
                const fg = ((p.splits.blended['19'] ?? 0) * 100).toFixed(0);
                const ft = ((p.splits.blended['20'] ?? 0) * 100).toFixed(0);
                const compared = comparePlayerIds.includes(p.id);
                return (
                  <tr key={p.id} className="hover:bg-[#EFECE5]">
                    <td className="py-2 pr-2 font-semibold text-[#16181D]">
                      <button
                        onClick={() => onInspectPlayer(p.id)}
                        className="hover:text-[#B3401D]"
                      >
                        {p.fullName}
                      </button>
                      {p.injuryStatus !== 'ACTIVE' && (
                        <span className="ml-1.5 rounded bg-[#FEF7E6] px-1 text-[10px] text-[#9A5B0A]">
                          {p.injuryStatus}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-[#5B616E]">
                      {p.position} · {p.proTeamAbbrev}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-[#B3401D]">
                      {p.blendedFPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#3F4552]">
                      {p.seasonFPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#3F4552]">
                      {p.last15FPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#3F4552]">
                      {p.last7FPG.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#3F4552]">
                      {(p.splits.blended['40'] ?? 0).toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right font-semibold text-[#1B6B4A]">
                      {stocks.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-right text-[#5B616E]">
                      {fg}% / {ft}%
                    </td>
                    <td className="py-2 px-2 text-right text-[#23262F]">
                      {poMap.get(p.proTeamId) ?? 0}g
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <button
                        onClick={() => onToggleCompare(p.id)}
                        className={`rounded p-1 ${
                          compared
                            ? 'bg-[#EEF4FC] text-[#2557A7]'
                            : 'bg-[#EFECE5] text-[#5B616E] hover:text-[#23262F]'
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
      <div className="ce-card p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#3F4552]">
          <Radio className="h-3.5 w-3.5 text-[#1B6B4A]" />
          Today&apos;s NBA Scoreboard ({data.scoreboard.length} games)
        </div>
        {data.scoreboard.length === 0 ? (
          <p className="text-xs text-[#5B616E]">No NBA games scheduled today.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {data.scoreboard.map((g) => (
              <div
                key={g.id}
                className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-[#5B616E]">
                  <span
                    className={
                      g.statusState === 'in'
                        ? 'text-[#1B6B4A]'
                        : g.statusState === 'post'
                          ? 'text-[#5B616E]'
                          : 'text-[#B3401D]'
                    }
                  >
                    {g.statusDetail}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between font-semibold text-[#23262F] tabular-nums">
                  <span>{g.awayAbbrev}</span>
                  <span>{g.awayScore}</span>
                </div>
                <div className="flex items-center justify-between font-semibold text-[#23262F] tabular-nums">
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
