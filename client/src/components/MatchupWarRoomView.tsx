import { Dices, RefreshCw, RotateCcw, SlidersHorizontal, Swords, Trophy } from 'lucide-react';
import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  InjuryOverride,
  MatchupSimulationResult,
  NormalizedLeagueData,
  SeasonSimulationResult,
} from '../../../shared/src/types';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  matchup: MatchupSimulationResult;
  seasonSim: SeasonSimulationResult;
  mcTrials: number;
  mcVolatility: number;
  opponentExtraStreams: number;
  useMatchupFactors: boolean;
  injuryOverrides: Record<number, InjuryOverride>;
  whatIfAddIds: number[];
  onChangeTrials: (trials: number) => void;
  onChangeVolatility: (vol: number) => void;
  onChangeOpponentStreams: (n: number) => void;
  onToggleMatchupFactors: () => void;
  onRerunMonteCarlo: () => void;
  onToggleInjuryOverride: (playerId: number, next: InjuryOverride) => void;
  onClearWhatIf: () => void;
  onInspectPlayer: (playerId: number) => void;
}

export const MatchupWarRoomView: React.FC<Props> = ({
  data,
  teamId,
  matchup,
  seasonSim,
  mcTrials,
  mcVolatility,
  opponentExtraStreams,
  useMatchupFactors,
  injuryOverrides,
  whatIfAddIds,
  onChangeTrials,
  onChangeVolatility,
  onChangeOpponentStreams,
  onToggleMatchupFactors,
  onRerunMonteCarlo,
  onToggleInjuryOverride,
  onClearWhatIf,
  onInspectPlayer,
}) => {
  const myTeam = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const oppTeam = data.teams.find((t) => t.id === matchup.oppTeamId);
  const isPoints = data.settings.isPointsLeague;
  const winPct = Math.round(matchup.winProb * 100);
  const lossPct = Math.round(matchup.lossProb * 100);

  const dtdPlayers = [...myTeam.roster, ...(oppTeam?.roster ?? [])].filter(
    (p) => p.injuryStatus !== 'ACTIVE'
  );

  const whatIfPlayers = data.freeAgents.filter((fa) =>
    whatIfAddIds.includes(fa.id)
  );

  return (
    <div className="space-y-5">
      {/* Matchup Header Banner */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Matchup Week {matchup.matchupPeriodId} · {matchup.trials.toLocaleString()}-Trial Monte Carlo Simulator
              </div>
              <h2 className="text-lg font-bold text-slate-100">
                {myTeam.name}{' '}
                <span className="text-slate-500">vs</span> {matchup.oppTeamName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-6 tabular-nums">
            <div className="text-right">
              <div className="text-xs text-slate-400">Current Score</div>
              <div className="text-xl font-bold text-slate-100">
                {matchup.myCurrentScore} – {matchup.oppCurrentScore}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">Projected Final</div>
              <div className="text-xl font-bold text-orange-400">
                {matchup.myProjectedScore} – {matchup.oppProjectedScore}
              </div>
            </div>
            <div className="rounded-lg border border-slate-700 bg-[#0B0F17] px-4 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Win Prob
              </div>
              <div
                className={`text-2xl font-extrabold ${
                  winPct >= 55
                    ? 'text-emerald-400'
                    : winPct >= 45
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {winPct}%
              </div>
            </div>
          </div>
        </div>

        {/* Win Probability Progress Bar */}
        <div className="mt-4">
          <div className="flex justify-between text-xs text-slate-400 tabular-nums">
            <span>{myTeam.abbrev} ({winPct}%)</span>
            <span>{oppTeam?.abbrev ?? 'OPP'} ({lossPct}%)</span>
          </div>
          <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="bg-emerald-500 transition-all duration-300"
              style={{ width: `${winPct}%` }}
            />
            <div
              className="bg-rose-500 transition-all duration-300"
              style={{ width: `${lossPct}%` }}
            />
          </div>
        </div>

        {/* Transparent Actual vs Unplayed Today vs Future Breakdown */}
        {isPoints && (
          <div className="mt-4 grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] p-3 text-xs tabular-nums sm:grid-cols-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Actual Locked / Live Now
              </div>
              <div className="mt-0.5 font-bold text-slate-100">
                {myTeam.abbrev} {matchup.myCurrentScore} · {oppTeam?.abbrev ?? 'OPP'} {matchup.oppCurrentScore}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Unplayed Today (Projected)
              </div>
              <div className="mt-0.5 font-bold text-orange-300">
                +{matchup.myTodayRemainingProj} · +{matchup.oppTodayRemainingProj}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Future Days (Projected)
              </div>
              <div className="mt-0.5 font-bold text-sky-300">
                +{matchup.myFutureDaysProj} · +{matchup.oppFutureDaysProj}
              </div>
            </div>
          </div>
        )}

        {(whatIfPlayers.length > 0 || Object.keys(injuryOverrides).length > 0) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-xs text-orange-200">
            <div>
              <strong>What-If Active:</strong>{' '}
              {whatIfPlayers.length > 0 && (
                <span>
                  Simulated Adds: {whatIfPlayers.map((p) => p.fullName).join(', ')}
                </span>
              )}
              {Object.keys(injuryOverrides).length > 0 && (
                <span className="ml-2">
                  Injury Overrides: {Object.keys(injuryOverrides).length}
                </span>
              )}
            </div>
            <button
              onClick={onClearWhatIf}
              className="flex items-center gap-1 rounded bg-orange-500/20 px-2 py-1 font-semibold hover:bg-orange-500/30"
            >
              <RotateCcw className="h-3 w-3" /> Reset What-If
            </button>
          </div>
        )}
      </div>

      {/* Interactive Monte Carlo Distribution Lab */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Dices className="h-4 w-4 text-orange-400" />
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                Monte Carlo Score Margin Distribution
              </h3>
              <p className="text-xs text-slate-400">
                Green = {myTeam.abbrev} wins · Red = {oppTeam?.abbrev ?? 'OPP'} wins
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5">
              {[1000, 5000, 10000].map((n) => (
                <button
                  key={n}
                  onClick={() => onChangeTrials(n)}
                  className={`rounded px-2 py-1 font-semibold tabular-nums ${
                    mcTrials === n
                      ? 'bg-orange-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {n / 1000}k
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5">
              {(
                [
                  [0.75, 'Low Var'],
                  [1.0, 'Normal'],
                  [1.35, 'Boom/Bust'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => onChangeVolatility(v)}
                  className={`rounded px-2 py-1 font-semibold ${
                    mcVolatility === v
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              onClick={onToggleMatchupFactors}
              className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                useMatchupFactors
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-800 text-slate-400'
              }`}
              title="Adjust daily projections by NBA Opponent Pace, Defense (DvP), Home/Away, and B2B fatigue"
            >
              Pace/DvP: {useMatchupFactors ? 'ON' : 'OFF'}
            </button>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] px-2 py-1">
              <span className="text-slate-400">Opp Streams:</span>
              {[0, 1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  onClick={() => onChangeOpponentStreams(n)}
                  className={`rounded px-1.5 py-0.5 font-bold ${
                    opponentExtraStreams === n
                      ? 'bg-rose-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  +{n}
                </button>
              ))}
            </div>

            <button
              onClick={onRerunMonteCarlo}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:border-orange-500/50 hover:text-orange-300"
            >
              <RefreshCw className="h-3 w-3" /> Re-run
            </button>
          </div>
        </div>

        {/* Floor / Median / Ceiling + Outcome Odds */}
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs tabular-nums">
          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-2.5">
            <div className="text-[10px] uppercase text-slate-400">{myTeam.abbrev} Floor (P10)</div>
            <div className="mt-0.5 text-base font-bold text-slate-200">{matchup.myFloor}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-2.5">
            <div className="text-[10px] uppercase text-slate-400">{myTeam.abbrev} Median (P50)</div>
            <div className="mt-0.5 text-base font-bold text-orange-300">{matchup.myMedian}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-2.5">
            <div className="text-[10px] uppercase text-slate-400">{myTeam.abbrev} Ceiling (P90)</div>
            <div className="mt-0.5 text-base font-bold text-emerald-400">{matchup.myCeiling}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Blowout Win %</div>
            <div className="mt-0.5 text-base font-bold text-emerald-300">
              {Math.round(matchup.blowoutWinProb * 100)}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0E1420] p-2.5">
            <div className="text-[10px] uppercase text-slate-400">Nail-Biter %</div>
            <div className="mt-0.5 text-base font-bold text-amber-300">
              {Math.round(matchup.closeGameProb * 100)}%
            </div>
          </div>
        </div>

        {matchup.marginHistogram.length > 0 && (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={matchup.marginHistogram}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="bucketLabel" stroke="#94A3B8" fontSize={10} />
                <YAxis stroke="#94A3B8" fontSize={10} unit="%" />
                <Tooltip
                  formatter={(value: any) => [`${value}% of trials`, 'Probability']}
                  contentStyle={{
                    backgroundColor: '#0B0F17',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
                  {matchup.marginHistogram.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.isWin ? '#10B981' : '#F43F5E'}
                      fillOpacity={0.85}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Points Trajectory OR Category Battleground Matrix */}
      {isPoints ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
              Projected Cumulative Points Trajectory
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={matchup.dailyTrajectory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0F17',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="myCumulativeProj"
                    name={myTeam.abbrev}
                    stroke="#FF6B2C"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="oppCumulativeProj"
                    name={oppTeam?.abbrev ?? 'OPP'}
                    stroke="#38BDF8"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
              Daily Active Starts Comparison ({data.settings.activeSlots.length}-Starter Cap)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={matchup.dailyTrajectory.filter((d) => !d.isAnchor)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0F17',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                  />
                  <Legend />
                  <Bar dataKey="myStarts" name={`${myTeam.abbrev} Starts`} fill="#FF6B2C" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="oppStarts" name={`${oppTeam?.abbrev ?? 'OPP'} Starts`} fill="#38BDF8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
            Category Battleground Matrix
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2">Cat</th>
                  <th className="py-2 text-right">My Curr</th>
                  <th className="py-2 text-right">Opp Curr</th>
                  <th className="py-2 text-right">My Proj</th>
                  <th className="py-2 text-right">Opp Proj</th>
                  <th className="py-2 text-right">Win %</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {matchup.categories.map((c) => (
                  <tr key={c.statId} className={c.isPunted ? 'opacity-45' : ''}>
                    <td className="py-2.5 font-bold text-slate-100">
                      {c.abbrev}{' '}
                      {c.isPunted && (
                        <span className="ml-1 rounded bg-slate-800 px-1 text-[10px] text-slate-400">
                          PUNT
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right text-slate-300">{c.myCurrent}</td>
                    <td className="py-2.5 text-right text-slate-300">{c.oppCurrent}</td>
                    <td className="py-2.5 text-right font-semibold text-slate-100">{c.myProjected}</td>
                    <td className="py-2.5 text-right font-semibold text-slate-100">{c.oppProjected}</td>
                    <td className="py-2.5 text-right font-bold">
                      {Math.round(c.winProb * 100)}%
                    </td>
                    <td className="py-2.5 text-right">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          c.classification === 'LOCKED_WIN'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : c.classification === 'BATTLEGROUND'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {c.classification.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rest-of-Season & Playoff Bracket Monte Carlo Odds */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                Rest-of-Season &amp; Playoff Bracket Monte Carlo ({seasonSim.trials.toLocaleString()} Seasons)
              </h3>
              <p className="text-xs text-slate-400">
                Simulates Weeks {data.currentMatchupPeriod}–{data.settings.regSeasonMatchupCount} exact ESPN schedule + Weeks {data.settings.playoffMatchupPeriods.join(', ')} playoff bracket
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-2">Team</th>
                <th className="py-2 px-2 text-right">Now</th>
                <th className="py-2 px-2 text-right">Proj W–L</th>
                <th className="py-2 px-2 text-right">Avg Seed</th>
                <th className="py-2 px-2 text-right">Playoffs (Top {data.settings.playoffTeamCount})</th>
                <th className="py-2 px-2 text-right">1st-Rd Bye</th>
                <th className="py-2 px-2 text-right">Finals</th>
                <th className="py-2 pl-2 text-right text-amber-300">Title %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {seasonSim.teams.map((t) => (
                <tr
                  key={t.teamId}
                  className={
                    t.teamId === myTeam.id
                      ? 'bg-orange-500/10 font-semibold text-orange-100'
                      : 'hover:bg-slate-800/30'
                  }
                >
                  <td className="py-2 pr-2 font-semibold">
                    {t.teamName} <span className="text-slate-400">({t.abbrev})</span>
                  </td>
                  <td className="py-2 px-2 text-right text-slate-400">
                    {t.currentWins}-{t.currentLosses}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-200">
                    {t.avgFinalWins}-{t.avgFinalLosses}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-300">#{t.avgSeed}</td>
                  <td className="py-2 px-2 text-right font-semibold text-emerald-400">
                    {Math.round(t.playoffProb * 100)}%
                  </td>
                  <td className="py-2 px-2 text-right text-sky-300">
                    {Math.round(t.byeProb * 100)}%
                  </td>
                  <td className="py-2 px-2 text-right text-slate-200">
                    {Math.round(t.finalsProb * 100)}%
                  </td>
                  <td className="py-2 pl-2 text-right font-bold text-amber-300">
                    {(t.champProb * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Injury / DTD What-If Panel */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-3 flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-orange-400" />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Injury &amp; DTD What-If Overrides
          </h3>
        </div>
        {dtdPlayers.length === 0 ? (
          <p className="text-xs text-slate-400">
            No injured or DTD players in this matchup right now.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dtdPlayers.map((p) => {
              const cur = injuryOverrides[p.id] ?? 'DEFAULT';
              const isMine = p.onTeamId === myTeam.id;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-xs"
                >
                  <div>
                    <button
                      onClick={() => onInspectPlayer(p.id)}
                      className="font-semibold text-slate-100 hover:text-orange-300"
                    >
                      {p.fullName}
                    </button>
                    <div className="text-[11px] text-slate-400">
                      {isMine ? myTeam.abbrev : oppTeam?.abbrev} · {p.injuryStatus}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {(['IN', 'DEFAULT', 'OUT'] as InjuryOverride[]).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => onToggleInjuryOverride(p.id, mode)}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          cur === mode
                            ? mode === 'IN'
                              ? 'bg-emerald-500 text-slate-950'
                              : mode === 'OUT'
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-600 text-white'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {mode === 'DEFAULT' ? 'AUTO' : mode}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
