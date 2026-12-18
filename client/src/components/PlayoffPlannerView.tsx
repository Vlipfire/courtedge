import { CalendarRange, ShieldCheck } from 'lucide-react';
import React, { useState } from 'react';
import type {
  NormalizedLeagueData,
  PlayoffScheduleReport,
} from '../../../shared/src/types';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  report: PlayoffScheduleReport;
}

export const PlayoffPlannerView: React.FC<Props> = ({
  data,
  teamId,
  report,
}) => {
  const [sortBy, setSortBy] = useState<'total' | 'offNight' | 'grade'>('total');
  const [viewMode, setViewMode] = useState<'playoffs' | 'stretch'>('playoffs');

  const weeksToShow =
    viewMode === 'stretch' && report.upcomingWeeks.length > 0
      ? report.upcomingWeeks
      : report.playoffWeeks;

  const weeksToPlayoffs = Math.max(
    0,
    (report.playoffWeeks[0] ?? 22) - data.currentMatchupPeriod
  );
  const deadlineText = data.settings.tradeDeadlineMs
    ? new Date(data.settings.tradeDeadlineMs).toLocaleDateString()
    : 'Check ESPN';

  const sortedNba = [...report.nbaTeams].sort((a, b) => {
    if (viewMode === 'stretch') {
      const sumA = weeksToShow.reduce((s, w) => s + (a.gamesByWeek[w] ?? 0), 0);
      const sumB = weeksToShow.reduce((s, w) => s + (b.gamesByWeek[w] ?? 0), 0);
      return sumB - sumA;
    }
    if (sortBy === 'offNight') return b.offNightPlayoffGames - a.offNightPlayoffGames;
    if (sortBy === 'grade') return b.grade - a.grade;
    return b.totalPlayoffGames - a.totalPlayoffGames || b.offNightPlayoffGames - a.offNightPlayoffGames;
  });

  return (
    <div className="space-y-5">
      {/* Stretch Run & Trade Deadline Countdown */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#121824] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 tabular-nums">
          <span>
            Playoffs Begin:{' '}
            <strong className="text-orange-300">
              Week {report.playoffWeeks[0]} ({weeksToPlayoffs} wks away)
            </strong>
          </span>
          <span>
            Trade Deadline: <strong className="text-slate-200">{deadlineText}</strong>
          </span>
        </div>
        <div className="flex rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5 font-bold">
          <button
            onClick={() => setViewMode('playoffs')}
            className={`rounded px-2.5 py-1 ${
              viewMode === 'playoffs'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-400'
            }`}
          >
            Playoffs (Wks {report.playoffWeeks.join('–')})
          </button>
          <button
            onClick={() => setViewMode('stretch')}
            className={`rounded px-2.5 py-1 ${
              viewMode === 'stretch'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-400'
            }`}
          >
            Next 4 Wks Stretch Run
          </button>
        </div>
      </div>
      {/* Trade-For / Trade-Away Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
            Playoff Schedule Winners (Trade-For Targets)
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {report.tradeForProTeams.map((abbr) => (
              <span
                key={abbr}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-200"
              >
                {abbr}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-rose-300">
            Playoff Schedule Traps (Trade-Away Candidates)
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {report.tradeAwayProTeams.map((abbr) => (
              <span
                key={abbr}
                className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-200"
              >
                {abbr}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* League Playoff Readiness */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
          <ShieldCheck className="h-4 w-4 text-orange-400" />
          League Playoff Readiness (Weeks {report.playoffWeeks.join(', ')})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-2">Rank</th>
                <th className="py-2 pr-2">Fantasy Team</th>
                <th className="py-2 pr-2 text-right">Roster Playoff Games</th>
                <th className="py-2 pr-2 text-right">Off-Night Games</th>
                <th className="py-2 text-right">Avg Sched Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {report.fantasyReadiness.map((r) => (
                <tr
                  key={r.teamId}
                  className={
                    r.teamId === teamId
                      ? 'bg-orange-500/10 font-semibold text-orange-200'
                      : 'hover:bg-slate-800/30'
                  }
                >
                  <td className="py-2 pr-2 font-bold">#{r.rank}</td>
                  <td className="py-2 pr-2">
                    {r.teamName} <span className="text-slate-400">({r.abbrev})</span>
                  </td>
                  <td className="py-2 pr-2 text-right font-bold text-slate-100">
                    {r.totalRosterPlayoffGames}
                  </td>
                  <td className="py-2 pr-2 text-right text-emerald-400">
                    {r.offNightRosterGames}
                  </td>
                  <td className="py-2 text-right font-semibold">{r.avgGrade}/100</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 30-Team NBA Playoff Schedule Grid */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-orange-400" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              30-Team NBA Playoff Schedule Grid
            </h3>
          </div>
          <div className="flex gap-1.5 text-xs">
            {(
              [
                ['total', 'Total Games'],
                ['offNight', 'Off-Nights'],
                ['grade', 'Grade'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setSortBy(key)}
                className={`rounded px-2.5 py-1 font-semibold ${
                  sortBy === key
                    ? 'bg-orange-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-2">NBA</th>
                {weeksToShow.map((w) => (
                  <th key={w} className="py-2 px-2 text-center">
                    Wk {w}
                  </th>
                ))}
                <th className="py-2 px-2 text-right">
                  {viewMode === 'stretch' ? '4-Wk Tot' : 'Total PO'}
                </th>
                <th className="py-2 px-2 text-right">Off-Nights</th>
                <th className="py-2 px-2 text-right">B2Bs</th>
                <th className="py-2 pl-2 text-right">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sortedNba.map((t) => {
                const stretchTot = weeksToShow.reduce(
                  (s, w) => s + (t.gamesByWeek[w] ?? 0),
                  0
                );
                return (
                <tr key={t.proTeamId} className="hover:bg-slate-800/30">
                  <td className="py-2 pr-2 font-bold text-slate-100">{t.abbrev}</td>
                  {weeksToShow.map((w) => {
                    const g = t.gamesByWeek[w] ?? 0;
                    const cls =
                      g >= 4
                        ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                        : g <= 2
                          ? 'bg-rose-500/20 text-rose-300 font-bold'
                          : 'text-slate-300';
                    return (
                      <td key={w} className="py-2 px-2 text-center">
                        <span className={`inline-block w-7 rounded py-0.5 ${cls}`}>
                          {g}
                        </span>
                      </td>
                    );
                  })}
                  <td className="py-2 px-2 text-right font-bold text-slate-100">
                    {viewMode === 'stretch' ? stretchTot : t.totalPlayoffGames}
                  </td>
                  <td className="py-2 px-2 text-right text-orange-300">
                    {t.offNightPlayoffGames}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-400">
                    {t.b2bCount}
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        t.tier === 'ELITE'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : t.tier === 'GOOD'
                            ? 'bg-sky-500/20 text-sky-300'
                            : t.tier === 'AVERAGE'
                              ? 'bg-slate-700 text-slate-200'
                              : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {t.grade} · {t.tier}
                    </span>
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
