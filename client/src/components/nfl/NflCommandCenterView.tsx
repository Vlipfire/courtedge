import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Flame,
  Radio,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import React from 'react';
import type {
  NflLineupAudit,
  NflMatchupSimulation,
  NflNormalizedLeagueData,
  NflRosterAuditReport,
  NflWaiverReport,
} from '../../../../shared/src/nfl/nflTypes';

interface Props {
  data: NflNormalizedLeagueData;
  rosterId: number;
  lens: 'DYNASTY' | 'REDRAFT';
  audit: NflRosterAuditReport;
  lineupAudit: NflLineupAudit;
  matchup: NflMatchupSimulation;
  waiver: NflWaiverReport;
  onInspectPlayer: (playerId: string) => void;
  onNavigate: (tab: 'audit' | 'trade' | 'matchup' | 'waiver') => void;
}

export const NflCommandCenterView: React.FC<Props> = ({
  data,
  rosterId,
  lens,
  audit,
  lineupAudit,
  matchup,
  waiver,
  onInspectPlayer,
  onNavigate,
}) => {
  const team = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const winPct = Math.round(matchup.winProb * 100);
  const topTargets =
    lens === 'DYNASTY'
      ? waiver.dynastyStashes.slice(0, 4)
      : waiver.winNowAdds.slice(0, 4);

  const tierBadge =
    audit.tier === 'CONTENDER'
      ? 'bg-[#ECF7F1] text-[#1B6B4A] border-[#1B6B4A]/25'
      : audit.tier === 'REBUILDER'
        ? 'bg-[#EEF4FC] text-[#2557A7] border-[#2557A7]/25'
        : 'bg-[#FEF7E6] text-[#9A5B0A] border-[#A16207]/25';

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Dynasty Window</span>
            <Crown className="h-4 w-4 text-[#1B6B4A]" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className={`rounded border px-2.5 py-1 text-xs font-extrabold ${tierBadge}`}>
              {audit.tier}
            </span>
            <span className="text-xs text-[#5B616E] tabular-nums">
              Age {audit.avgStarterAge}
            </span>
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            Win-Now <strong className="text-[#23262F]">#{audit.winNowRank}</strong> · Dynasty{' '}
            <strong className="text-[#1B6B4A]">#{audit.dynastyRank}</strong>
          </div>
        </div>

        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Week {data.currentWeek} Win Prob</span>
            <TrendingUp className="h-4 w-4 text-[#1B6B4A]" />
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
              {matchup.isBye ? 'BYE' : `${winPct}%`}
            </span>
            <span className="truncate text-xs text-[#5B616E]">
              {matchup.isBye ? 'Playoff Bye / Off' : `vs ${matchup.oppTeamName}`}
            </span>
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            Proj: <strong className="text-[#23262F]">{matchup.myProjectedPts}</strong>
            {!matchup.isBye && (
              <>
                {' '}– <strong className="text-[#23262F]">{matchup.oppProjectedPts}</strong>
              </>
            )}
          </div>
        </div>

        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>Start/Sit Edge</span>
            <Sparkles className="h-4 w-4 text-[#9A5B0A]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-3xl font-bold ${
                lineupAudit.potentialGain >= 3 ? 'text-[#9A5B0A]' : 'text-[#1B6B4A]'
              }`}
            >
              {lineupAudit.potentialGain >= 3
                ? `+${lineupAudit.potentialGain.toFixed(1)}`
                : 'OPTIMAL'}
            </span>
            {lineupAudit.potentialGain >= 3 && (
              <span className="text-xs text-[#5B616E]">pts gain</span>
            )}
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            Optimal: <strong className="text-[#23262F]">{lineupAudit.optimalProjectedPts}</strong> pts
          </div>
        </div>

        <div className="ce-card p-4">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#5B616E]">
            <span>FAAB &amp; Draft Capital</span>
            <Flame className="h-4 w-4 text-[#9A5B0A]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl font-bold text-[#16181D]">
              ${team.faabRemaining}
            </span>
            <span className="text-xs text-[#5B616E]">/ ${data.faabBudget}</span>
          </div>
          <div className="mt-2 text-xs text-[#5B616E] tabular-nums">
            {team.picks.length} future picks ·{' '}
            <strong className="text-[#1B6B4A]">
              {audit.draftCapitalScore.toLocaleString()}
            </strong>{' '}
            val
          </div>
        </div>
      </div>

      {/* Urgent Lineup & Strategy Alerts */}
      {lineupAudit.alerts.length > 0 ? (
        <div className="ce-card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
            <AlertTriangle className="h-4 w-4 text-[#9A5B0A]" />
            Week {data.currentWeek} Lineup Alerts ({lineupAudit.alerts.length})
          </h2>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {lineupAudit.alerts.map((a) => (
              <div
                key={a.id}
                className={`rounded-lg border p-3 ${
                  a.severity === 'CRITICAL'
                    ? 'border-[#C62839]/25 bg-[#FDEEEF] text-[#C62839]'
                    : a.severity === 'OPTIMIZE'
                      ? 'border-[#A16207]/25 bg-[#FEF7E6] text-[#9A5B0A]'
                      : 'border-[#2557A7]/25 bg-[#EEF4FC] text-[#2557A7]'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider">
                  {a.severity}
                </div>
                <div className="mt-0.5 text-sm font-semibold text-[#16181D]">
                  {a.title}
                </div>
                <div className="mt-0.5 text-xs opacity-90">{a.detail}</div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-[#1B6B4A]/25 bg-[#ECF7F1] p-4 text-[#1B6B4A]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <strong>Starting lineup is clean for Week {data.currentWeek}.</strong> No injured starters or bench leaks detected.
          </div>
        </div>
      )}

      {/* Main Split: Optimal Lineup + Top Waiver / Dynasty Stashes */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="ce-card p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
                Week {data.currentWeek} Optimal Starters
              </h2>
              <p className="text-xs text-[#5B616E]">
                {data.isSuperflex ? 'Superflex' : '1QB'} · {data.ppr} PPR
                {data.tePremium > 0 ? ` · +${data.tePremium} TEP` : ''} · {data.passTdPts}pt Pass TD
              </p>
            </div>
            <button
              onClick={() => onNavigate('audit')}
              className="rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 text-xs font-medium text-[#23262F] hover:border-[#1B6B4A]/25 hover:text-[#1B6B4A]"
            >
              Dynasty Audit →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-black/[0.08] text-[#5B616E]">
                  <th className="py-2 pr-2">Slot</th>
                  <th className="py-2 pr-2">Player</th>
                  <th className="py-2 pr-2">NFL</th>
                  <th className="py-2 pr-2">Age</th>
                  <th className="py-2 pr-2 text-right">PPG</th>
                  <th className="py-2 text-right">Proj Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {lineupAudit.assignments.map((a, idx) => (
                  <tr key={`${a.slot}-${idx}`} className="hover:bg-[#EFECE5]">
                    <td className="py-2 pr-2">
                      <span className="inline-block w-12 rounded bg-[#EFECE5] px-1.5 py-0.5 text-center font-bold text-[#1B6B4A]">
                        {a.slot}
                      </span>
                    </td>
                    <td className="py-2 pr-2 font-semibold text-[#16181D]">
                      {a.player ? <button onClick={() => onInspectPlayer(a.player!.id)} className="min-h-9 text-left hover:text-[#1B6B4A]">{a.player.fullName}</button> : <span className="italic text-[#7A808D]">Empty</span>}
                    </td>
                    <td className="py-2 pr-2 text-[#5B616E]">{a.player?.team ?? '—'}</td>
                    <td className="py-2 pr-2 text-[#5B616E]">{a.player?.age ?? '—'}</td>
                    <td className="py-2 pr-2 text-right text-[#3F4552]">
                      {a.player && a.player.gamesPlayed > 0 ? a.player.seasonPpg.toFixed(1) : '—'}
                    </td>
                    <td className="py-2 text-right font-bold text-[#16181D]">
                      {a.projectedPts.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ce-card p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
                Top {lens === 'DYNASTY' ? 'Dynasty Stashes' : 'Redraft Waiver Adds'}
              </h2>
              <p className="text-xs text-[#5B616E]">
                Unrostered in {data.name} · Scaled to ${data.faabBudget} FAAB
              </p>
            </div>
            <button
              onClick={() => onNavigate('waiver')}
              className="rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 text-xs font-medium text-[#23262F] hover:border-[#1B6B4A]/25 hover:text-[#1B6B4A]"
            >
              Waiver Lab →
            </button>
          </div>
          <div className="space-y-2.5">
            {topTargets.map((t, i) => (
              <div
                key={t.player.id}
                className="flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#ECF7F1] text-[11px] font-bold text-[#1B6B4A]">
                      {i + 1}
                    </span>
                    <span className="font-semibold text-[#16181D]">
                      {t.player.fullName}
                    </span>
                    <span className="text-xs text-[#5B616E]">
                      {t.player.position} · {t.player.team}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#5B616E]">{t.reason}</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs font-bold text-[#1B6B4A]">
                    ${t.recommendedFaabDollars} FAAB
                  </div>
                  <div className="text-[10px] text-[#5B616E]">
                    {t.recommendedFaabPct}% budget
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live NFL Scoreboard Strip */}
      <div className="ce-card p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#3F4552]">
          <Radio className="h-3.5 w-3.5 text-[#1B6B4A]" />
          NFL Week {data.currentWeek} Scoreboard ({data.scoreboard.length} games)
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {data.scoreboard.slice(0, 16).map((g) => (
            <div
              key={g.id}
              className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] px-2.5 py-2 text-xs tabular-nums"
            >
              <div className="truncate text-[10px] font-semibold text-[#1B6B4A]">
                {g.statusDetail}
              </div>
              <div className="mt-1 flex justify-between font-semibold text-[#23262F]">
                <span>{g.awayAbbrev}</span>
                <span>{g.awayScore}</span>
              </div>
              <div className="flex justify-between font-semibold text-[#23262F]">
                <span>{g.homeAbbrev}</span>
                <span>{g.homeScore}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
