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
      <div className="ce-card p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
          <Compass className="h-4 w-4 text-[#1B6B4A]" />
          Dynasty &amp; Roster Construction Directives ({myTeam.teamName})
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {audit.directives.map((d, i) => (
            <div
              key={i}
              className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3.5"
            >
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  d.severity === 'ACTION'
                    ? 'bg-[#FDEEEF] text-[#C62839]'
                    : d.severity === 'OPPORTUNITY'
                      ? 'bg-[#FEF7E6] text-[#9A5B0A]'
                      : 'bg-[#ECF7F1] text-[#1B6B4A]'
                }`}
              >
                {d.severity}
              </span>
              <div className="mt-1.5 text-sm font-bold text-[#16181D]">
                {d.title}
              </div>
              <p className="mt-0.5 text-xs text-[#5B616E]">{d.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Positional Strength Chart + Sell-Before-Cliff / Cornerstones */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="ce-card p-4 lg:col-span-6">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
            Positional Dynasty Strength &amp; Average Age
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={audit.positionalBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E6DF" />
                <XAxis dataKey="position" stroke="#6B7280" fontSize={12} />
                <YAxis stroke="#6B7280" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E3DC', color: '#16181D', borderRadius: '12px', boxShadow: '0 8px 24px rgba(15,23,42,0.10)',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="dynastyValue"
                  name="Dynasty Value"
                  fill="#1B6B4A"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
            {audit.positionalBreakdown.map((p) => (
              <div
                key={p.position}
                className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-2"
              >
                <div className="font-bold text-[#23262F]">{p.position}</div>
                <div className="text-[11px] text-[#1B6B4A]">
                  #{p.leagueRank} ({p.grade})
                </div>
                <div className="text-[10px] text-[#5B616E]">Avg {p.avgAge}y</div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-6">
          <div className="ce-card p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1B6B4A]">
              <Layers className="h-4 w-4" />
              Young Cornerstones (Build Around)
            </h3>
            <div className="flex flex-wrap gap-2">
              {audit.cornerstones.length === 0 ? (
                <span className="text-xs text-[#5B616E]">No high-tier young cornerstones detected.</span>
              ) : (
                audit.cornerstones.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onInspectPlayer(p.id)}
                    className="rounded-lg border border-[#1B6B4A]/25 bg-[#ECF7F1] px-2.5 py-1 text-xs font-semibold text-[#1B6B4A] tabular-nums hover:bg-[#ECF7F1]"
                  >
                    {p.fullName} ({p.position}, {p.age ?? '?'}y) · {p.dynastyValue.toLocaleString()}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="ce-card p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#9A5B0A]">
              <ShieldAlert className="h-4 w-4" />
              Age-Curve Watch (Sell Before Cliff)
            </h3>
            <div className="flex flex-wrap gap-2">
              {audit.sellBeforeCliff.length === 0 ? (
                <span className="text-xs text-[#5B616E]">No aging starters near age cliff!</span>
              ) : (
                audit.sellBeforeCliff.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onInspectPlayer(p.id)}
                    className="rounded-lg border border-[#A16207]/25 bg-[#FEF7E6] px-2.5 py-1 text-xs font-semibold text-[#9A5B0A] tabular-nums hover:bg-[#FEF7E6]"
                  >
                    {p.fullName} ({p.position}, {p.age ?? '?'}y · {p.ageCurveTier})
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Owned Future Draft Picks */}
          <div className="ce-card p-4">
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#2557A7]">
              Owned Rookie Draft Picks ({myTeam.picks.length})
            </h3>
            {myTeam.picks.length === 0 ? (
              <p className="text-xs text-[#5B616E]">Redraft mode — no future rookie picks.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {myTeam.picks.map((pk) => (
                  <span
                    key={pk.id}
                    className="rounded border border-[#2557A7]/25 bg-[#EEF4FC] px-2 py-1 text-[11px] font-semibold text-[#2557A7] tabular-nums"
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
        <div className="ce-card p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
            <GraduationCap className="h-4 w-4 text-[#2557A7]" />
            2027 Rookie Draft Pick Tier Board
          </h3>
          <div className="space-y-2 text-xs">
            {ROOKIE_2027_TIER_BOARD.map((t) => (
              <div
                key={t.pickRange}
                className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#2557A7]">
                    {t.pickRange} · {t.tierName}
                  </span>
                  <span className="tabular-nums text-[11px] font-semibold text-[#1B6B4A]">
                    {t.dynastyValueRange}
                  </span>
                </div>
                <div className="mt-1 text-[#23262F]">{t.targetProfiles}</div>
                <div className="mt-0.5 text-[11px] text-[#5B616E]">{t.tepNote}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="ce-card p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
            <Calendar className="h-4 w-4 text-[#9A5B0A]" />
            Bye-Week Conflict Matrix ({myTeam.teamName})
          </h3>
          <div className="space-y-2 text-xs">
            {byeMatrix.map((row) => (
              <div
                key={row.week}
                className={`rounded-lg border p-2.5 ${
                  row.severity === 'HIGH'
                    ? 'border-[#C62839]/25 bg-[#FDEEEF]'
                    : row.severity === 'MEDIUM'
                      ? 'border-[#A16207]/25 bg-[#FEF7E6]'
                      : 'border-black/[0.08] bg-[#F6F5F0]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#16181D]">Week {row.week} Bye</span>
                  <span className="tabular-nums text-[11px] text-[#3F4552]">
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
                          ? 'bg-[#FDF1EC] text-[#B3401D]'
                          : 'bg-[#EFECE5] text-[#3F4552]'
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
      <div className="ce-card p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
          <Trophy className="h-4 w-4 text-[#9A5B0A]" />
          League Dynasty &amp; Contender Power Matrix
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-black/[0.08] text-[#5B616E]">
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
            <tbody className="divide-y divide-black/[0.06]">
              {audit.powerMatrix.map((row) => (
                <tr
                  key={row.rosterId}
                  className={
                    row.rosterId === myTeam.rosterId
                      ? 'bg-[#ECF7F1] font-semibold text-[#1B6B4A]'
                      : 'hover:bg-[#EFECE5]'
                  }
                >
                  <td className="py-2 pr-2 font-bold">#{row.dynastyRank}</td>
                  <td className="py-2 pr-2">{row.teamName}</td>
                  <td className="py-2 pr-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        row.tier === 'CONTENDER'
                          ? 'bg-[#ECF7F1] text-[#1B6B4A]'
                          : row.tier === 'REBUILDER'
                            ? 'bg-[#EEF4FC] text-[#2557A7]'
                            : 'bg-[#FEF7E6] text-[#9A5B0A]'
                      }`}
                    >
                      {row.tier}
                    </span>
                  </td>
                  <td className="py-2 pr-2 text-right text-[#3F4552]">{row.record}</td>
                  <td className="py-2 pr-2 text-right font-semibold">#{row.winNowRank}</td>
                  <td className="py-2 pr-2 text-right">{row.dynastyScore.toLocaleString()}</td>
                  <td className="py-2 pr-2 text-right text-[#2557A7]">
                    {row.draftCapitalScore.toLocaleString()}
                  </td>
                  <td className="py-2 pr-2 text-right text-[#3F4552]">{row.avgStarterAge}y</td>
                  <td className="py-2 text-right text-[#3F4552]">{row.maxPf}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
