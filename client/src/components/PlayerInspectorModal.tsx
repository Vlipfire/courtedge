import { Calendar, GitCompare, PlusCircle, Star, StickyNote, X } from 'lucide-react';
import React from 'react';
import { getGameMatchupFactor } from '../../../shared/src/analytics/nbaMatchupFactors';
import { getScoringPeriodShortDate } from '../../../shared/src/analytics/scheduleUtils';
import { computeFantasyPoints } from '../../../shared/src/analytics/valuationEngine';
import { OFF_NIGHT_MAX_GAMES, PRO_TEAM_MAP } from '../../../shared/src/constants';
import type {
  NormalizedLeagueData,
  NormalizedPlayer,
  PlayoffScheduleReport,
  StatLine,
} from '../../../shared/src/types';
import { PlayerInsightPanel } from './PlayerInsightPanel';

interface Props {
  player: NormalizedPlayer | null;
  data: NormalizedLeagueData;
  playoffReport: PlayoffScheduleReport;
  note: string;
  isWatchlisted: boolean;
  isCompared: boolean;
  onClose: () => void;
  onSaveNote: (playerId: number, note: string) => void;
  onToggleWatchlist: (playerId: number) => void;
  onToggleCompare: (playerId: number) => void;
  onStageAdd?: (playerId: number) => void;
}

export const PlayerInspectorModal: React.FC<Props> = ({
  player,
  data,
  playoffReport,
  note,
  isWatchlisted,
  isCompared,
  onClose,
  onSaveNote,
  onToggleWatchlist,
  onToggleCompare,
  onStageAdd,
}) => {
  if (!player) return null;

  const weights = data.settings.scoringWeights;
  const spNow = data.currentScoringPeriodId;
  const teamSched = data.proSchedule[player.proTeamId] ?? {};
  const poRow = playoffReport.nbaTeams.find((t) => t.proTeamId === player.proTeamId);

  const upcomingDays = Array.from({ length: 14 }, (_, i) => spNow + i)
    .map((sp) => {
      const games = teamSched[sp] ?? [];
      if (games.length === 0) return null;
      const g = games[0];
      const isHome = g.homeProTeamId === player.proTeamId;
      const oppId = isHome ? g.awayProTeamId : g.homeProTeamId;
      const opp = PRO_TEAM_MAP[oppId] ?? 'NBA';
      const nbaCount = data.nbaGamesPerDay[sp] ?? 0;
      const isB2b = (teamSched[sp - 1]?.length ?? 0) > 0;
      const mf = getGameMatchupFactor(player.proTeamId, sp, data.proSchedule);
      return {
        sp,
        dateLabel: getScoringPeriodShortDate(sp, data.proSchedule),
        matchup: `${isHome ? 'vs' : '@'} ${opp}`,
        isOffNight: nbaCount > 0 && nbaCount <= OFF_NIGHT_MAX_GAMES,
        isB2b,
        tier: mf.tier,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const splitRows: Array<{ label: string; gp: string; line: StatLine }> = [
    { label: 'Blended', gp: '—', line: player.splits.blended },
    { label: 'Season', gp: String(player.splits.seasonGP), line: player.splits.season },
    { label: 'Last 30', gp: String(player.splits.last30GP), line: player.splits.last30 },
    { label: 'Last 15', gp: String(player.splits.last15GP), line: player.splits.last15 },
    { label: 'Last 7', gp: String(player.splits.last7GP), line: player.splits.last7 },
    { label: 'ESPN Proj', gp: '—', line: player.splits.projected },
  ];

  const fmtPct = (v?: number) => (v && v > 0 ? `${(v * 100).toFixed(1)}%` : '—');
  const fmt1 = (v?: number) => (v !== undefined && Number.isFinite(v) ? v.toFixed(1) : '—');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#121824] p-5 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-extrabold text-slate-100">
                {player.fullName}
              </h2>
              <span className="rounded bg-orange-500/20 px-2 py-0.5 text-xs font-bold text-orange-300">
                {player.position} · {player.proTeamAbbrev}
              </span>
              <span
                className={`rounded px-2 py-0.5 text-xs font-bold ${
                  player.injuryStatus === 'ACTIVE'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {player.injuryStatus}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                Rank #{player.rank} · {player.percentOwned.toFixed(1)}% Owned
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                  player.consistencyTier === 'IRONMAN'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : player.consistencyTier === 'BOOM_BUST'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-slate-800 text-slate-300'
                }`}
              >
                {player.consistencyTier.replace('_', '/')} (±{Math.round(player.volatilityPct * 100)}%)
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs tabular-nums text-slate-300">
              <span>
                Blended: <strong className="text-orange-400">{player.blendedFPG.toFixed(1)} FP/G</strong>
              </span>
              <span>
                VORP: <strong className="text-emerald-400">{player.vorp >= 0 ? '+' : ''}{player.vorp}</strong>
              </span>
              <span>
                Trend (L15 vs Szn):{' '}
                <strong className={player.trendDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {player.trendDelta >= 0 ? '+' : ''}{player.trendDelta.toFixed(1)}
                </strong>
              </span>
              <span>
                League Scoring Edge:{' '}
                <strong className="text-sky-300">
                  {player.leagueScoringEdge >= 0 ? '+' : ''}{player.leagueScoringEdge.toFixed(1)}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onToggleWatchlist(player.id)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                isWatchlisted
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              <Star className="h-3.5 w-3.5" fill={isWatchlisted ? 'currentColor' : 'none'} />
              Watch
            </button>
            <button
              onClick={() => onToggleCompare(player.id)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                isCompared
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              <GitCompare className="h-3.5 w-3.5" />
              {isCompared ? 'In Compare' : 'Compare'}
            </button>
            {player.onTeamId === 0 && onStageAdd && (
              <button
                onClick={() => {
                  onStageAdd(player.id);
                  onClose();
                }}
                className="flex items-center gap-1 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-orange-400"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Simulate Add
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <PlayerInsightPanel key={player.id} player={player} data={data} />

        {/* 5-Window Stat Splits Table */}
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
            Complete Stat Splits (Per Game)
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0E1420]">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-2.5 py-2">Window</th>
                  <th className="px-2 py-2 text-right">GP</th>
                  <th className="px-2 py-2 text-right text-orange-300">FP/G</th>
                  <th className="px-2 py-2 text-right">MPG</th>
                  <th className="px-2 py-2 text-right">PTS</th>
                  <th className="px-2 py-2 text-right">REB</th>
                  <th className="px-2 py-2 text-right">AST</th>
                  <th className="px-2 py-2 text-right text-emerald-300">STL</th>
                  <th className="px-2 py-2 text-right text-emerald-300">BLK</th>
                  <th className="px-2 py-2 text-right text-rose-300">TO</th>
                  <th className="px-2 py-2 text-right">FG%</th>
                  <th className="px-2 py-2 text-right">FT%</th>
                  <th className="px-2 py-2 text-right">3PM</th>
                  <th className="px-2 py-2 text-right">DD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {splitRows.map((row) => {
                  const hasData = Object.keys(row.line).length > 0;
                  const fpg = hasData ? computeFantasyPoints(row.line, weights) : 0;
                  return (
                    <tr
                      key={row.label}
                      className={row.label === 'Blended' ? 'bg-orange-500/10 font-semibold' : ''}
                    >
                      <td className="px-2.5 py-2 text-slate-200">{row.label}</td>
                      <td className="px-2 py-2 text-right text-slate-400">{row.gp}</td>
                      <td className="px-2 py-2 text-right font-bold text-orange-300">
                        {hasData ? fpg.toFixed(1) : '—'}
                      </td>
                      <td className="px-2 py-2 text-right text-slate-300">{fmt1(row.line['40'])}</td>
                      <td className="px-2 py-2 text-right text-slate-100">{fmt1(row.line['0'])}</td>
                      <td className="px-2 py-2 text-right text-slate-100">{fmt1(row.line['6'])}</td>
                      <td className="px-2 py-2 text-right text-slate-100">{fmt1(row.line['3'])}</td>
                      <td className="px-2 py-2 text-right font-semibold text-emerald-300">
                        {fmt1(row.line['2'])}
                      </td>
                      <td className="px-2 py-2 text-right font-semibold text-emerald-300">
                        {fmt1(row.line['1'])}
                      </td>
                      <td className="px-2 py-2 text-right text-rose-300">{fmt1(row.line['11'])}</td>
                      <td className="px-2 py-2 text-right text-slate-300">{fmtPct(row.line['19'])}</td>
                      <td className="px-2 py-2 text-right text-slate-300">{fmtPct(row.line['20'])}</td>
                      <td className="px-2 py-2 text-right text-slate-300">{fmt1(row.line['17'])}</td>
                      <td className="px-2 py-2 text-right text-slate-400">{fmt1(row.line['37'])}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Upcoming 14-Day Schedule + Playoff Weeks */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-3 lg:col-span-8">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-orange-400" />
              Upcoming 14-Day Schedule ({upcomingDays.length} games)
            </div>
            <div className="flex flex-wrap gap-2">
              {upcomingDays.map((d) => (
                <div
                  key={d.sp}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                    d.isOffNight
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-slate-800 bg-[#121824]'
                  }`}
                >
                  <div className="font-semibold text-slate-200">{d.dateLabel}</div>
                  <div className="text-[11px] text-slate-400">
                    {d.matchup}
                    {d.isOffNight && (
                      <span className="ml-1 font-bold text-emerald-300">OFF</span>
                    )}
                    {d.isB2b && (
                      <span className="ml-1 font-bold text-amber-300">B2B</span>
                    )}
                    {d.tier === 'EASY' && (
                      <span className="ml-1 font-bold text-emerald-400">EASY</span>
                    )}
                    {d.tier === 'TOUGH' && (
                      <span className="ml-1 font-bold text-rose-400">TOUGH</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-3 lg:col-span-4">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Playoff Schedule ({player.proTeamAbbrev})
            </div>
            {poRow ? (
              <div className="space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Playoff Games</span>
                  <strong className="text-slate-100">{poRow.totalPlayoffGames}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Off-Night Playoff Games</span>
                  <strong className="text-orange-300">{poRow.offNightPlayoffGames}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Schedule Grade</span>
                  <strong className="text-emerald-400">
                    {poRow.grade}/100 ({poRow.tier})
                  </strong>
                </div>
                <div className="mt-2 flex gap-1.5 pt-1">
                  {playoffReport.playoffWeeks.map((w) => (
                    <div
                      key={w}
                      className="flex-1 rounded bg-[#121824] p-1.5 text-center"
                    >
                      <div className="text-[10px] text-slate-400">Wk {w}</div>
                      <div className="font-bold text-slate-100">
                        {poRow.gamesByWeek[w] ?? 0}g
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No playoff schedule data.</p>
            )}
          </div>
        </div>

        {/* Personal Scouting Notes */}
        <div className="mt-4">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <StickyNote className="h-3.5 w-3.5 text-amber-400" />
            Personal Scouting Note (Saved Locally)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => onSaveNote(player.id, e.target.value)}
            placeholder="Add trade target notes, injury timeline, or streaming reminders..."
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
