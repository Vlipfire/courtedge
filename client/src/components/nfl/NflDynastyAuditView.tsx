import { Calendar, Compass, GraduationCap, Layers, ShieldAlert, Trophy } from 'lucide-react';
import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildByeWeekConflictMatrix,
  ROOKIE_2027_TIER_BOARD,
} from '../../../../shared/src/nfl/nflRookieBoard';
import type {
  NflNormalizedLeagueData,
  NflRosterAuditReport,
} from '../../../../shared/src/nfl/nflTypes';

interface Props {
  data: NflNormalizedLeagueData;
  rosterId: number;
  audit: NflRosterAuditReport;
  onInspectPlayer: (playerId: string) => void;
}

export const NflDynastyAuditView: React.FC<Props> = ({
  data,
  rosterId,
  audit,
  onInspectPlayer,
}) => {
  const myTeam = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const byeMatrix = useMemo(() => buildByeWeekConflictMatrix(myTeam), [myTeam]);

  return (
    <div className="space-y-5">
      {/* Strategic Directives */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
          <Compass className="h-4 w-4 text-emerald-400" />
          Dynasty &amp; Roster Construction Directives ({myTeam.teamName})
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {audit.directives.map((d, i) => (
            <div
              key={i}
              className="rounded-lg border border-slate-800 bg-[#0E1420] p-3.5"
            >
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  d.severity === 'ACTION'
                    ? 'bg-rose-500/20 text-rose-300'
                    : d.severity === 'OPPORTUNITY'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {d.severity}
              </span>
              <div className="mt-1.5 text-sm font-bold text-slate-100">
                {d.title}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">{d.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Positional Strength Chart + Sell-Before-Cliff / Cornerstones */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4 lg:col-span-6">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
            Positional Dynasty Strength &amp; Average Age
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={audit.positionalBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="position" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B0F17',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="dynastyValue"
                  name="Dynasty Value"
                  fill="#10B981"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
            {audit.positionalBreakdown.map((p) => (
              <div
                key={p.position}
                className="rounded-lg border border-slate-800 bg-[#0E1420] p-2"
              >
                <div className="font-bold text-slate-200">{p.position}</div>
                <div className="text-[11px] text-emerald-300">
                  #{p.leagueRank} ({p.grade})
                </div>
                <div className="text-[10px] text-slate-400">Avg {p.avgAge}y</div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
              <Layers className="h-4 w-4" />
              Young Cornerstones (Build Around)
            </h3>
            <div className="flex flex-wrap gap-2">
              {audit.cornerstones.length === 0 ? (
                <span className="text-xs text-slate-400">No high-tier young cornerstones detected.</span>
              ) : (
                audit.cornerstones.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onInspectPlayer(p.id)}
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-200 tabular-nums hover:bg-emerald-500/20"
                  >
                    {p.fullName} ({p.position}, {p.age ?? '?'}y) · {p.dynastyValue.toLocaleString()}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <ShieldAlert className="h-4 w-4" />
              Age-Curve Watch (Sell Before Cliff)
            </h3>
            <div className="flex flex-wrap gap-2">
              {audit.sellBeforeCliff.length === 0 ? (
                <span className="text-xs text-slate-400">No aging starters near age cliff!</span>
              ) : (
                audit.sellBeforeCliff.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onInspectPlayer(p.id)}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200 tabular-nums hover:bg-amber-500/20"
                  >
                    {p.fullName} ({p.position}, {p.age ?? '?'}y · {p.ageCurveTier})
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Owned Future Draft Picks */}
          <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-sky-300">
              Owned Rookie Draft Picks ({myTeam.picks.length})
            </h3>
            {myTeam.picks.length === 0 ? (
              <p className="text-xs text-slate-400">Redraft mode — no future rookie picks.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {myTeam.picks.map((pk) => (
                  <span
                    key={pk.id}
                    className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200 tabular-nums"
                  >
                    {pk.label} · {pk.dynastyValue.toLocaleString()}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2027 Rookie Mock Draft Tier Board + Bye-Week Conflict Matrix */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <GraduationCap className="h-4 w-4 text-sky-400" />
            2027 Rookie Draft Pick Tier Board
          </h3>
          <div className="space-y-2 text-xs">
            {ROOKIE_2027_TIER_BOARD.map((t) => (
              <div
                key={t.pickRange}
                className="rounded-lg border border-slate-800 bg-[#0E1420] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sky-300">
                    {t.pickRange} · {t.tierName}
                  </span>
                  <span className="tabular-nums text-[11px] font-semibold text-emerald-300">
                    {t.dynastyValueRange}
                  </span>
                </div>
                <div className="mt-1 text-slate-200">{t.targetProfiles}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{t.tepNote}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <Calendar className="h-4 w-4 text-amber-400" />
            Bye-Week Conflict Matrix ({myTeam.teamName})
          </h3>
          <div className="space-y-2 text-xs">
            {byeMatrix.map((row) => (
              <div
                key={row.week}
                className={`rounded-lg border p-2.5 ${
                  row.severity === 'HIGH'
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : row.severity === 'MEDIUM'
                      ? 'border-amber-500/35 bg-amber-500/5'
                      : 'border-slate-800 bg-[#0E1420]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-100">Week {row.week} Bye</span>
                  <span className="tabular-nums text-[11px] text-slate-300">
                    {row.starterCount} starter{row.starterCount === 1 ? '' : 's'} · {row.playersOnBye.length} total
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {row.playersOnBye.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onInspectPlayer(p.id)}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        p.isStarter
                          ? 'bg-orange-500/20 text-orange-200'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {p.fullName} ({p.position})
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* League Power Matrix */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
          <Trophy className="h-4 w-4 text-amber-400" />
          League Dynasty &amp; Contender Power Matrix
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-2">Dynasty #</th>
                <th className="py-2 pr-2">Team</th>
                <th className="py-2 pr-2">Tier</th>
                <th className="py-2 pr-2 text-right">Record</th>
                <th className="py-2 pr-2 text-right">Win-Now #</th>
                <th className="py-2 pr-2 text-right">Roster Val</th>
                <th className="py-2 pr-2 text-right">Picks Val</th>
                <th className="py-2 pr-2 text-right">Avg Age</th>
                <th className="py-2 text-right">MaxPF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {audit.powerMatrix.map((row) => (
                <tr
                  key={row.rosterId}
                  className={
                    row.rosterId === myTeam.rosterId
                      ? 'bg-emerald-500/10 font-semibold text-emerald-200'
                      : 'hover:bg-slate-800/30'
                  }
                >
                  <td className="py-2 pr-2 font-bold">#{row.dynastyRank}</td>
                  <td className="py-2 pr-2">{row.teamName}</td>
                  <td className="py-2 pr-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        row.tier === 'CONTENDER'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : row.tier === 'REBUILDER'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {row.tier}
                    </span>
                  </td>
                  <td className="py-2 pr-2 text-right text-slate-300">{row.record}</td>
                  <td className="py-2 pr-2 text-right font-semibold">#{row.winNowRank}</td>
                  <td className="py-2 pr-2 text-right">{row.dynastyScore.toLocaleString()}</td>
                  <td className="py-2 pr-2 text-right text-sky-300">
                    {row.draftCapitalScore.toLocaleString()}
                  </td>
                  <td className="py-2 pr-2 text-right text-slate-300">{row.avgStarterAge}y</td>
                  <td className="py-2 text-right text-slate-300">{row.maxPf}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
