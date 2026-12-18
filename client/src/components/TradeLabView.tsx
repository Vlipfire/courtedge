import {
  AlertTriangle,
  ArrowLeftRight,
  Bookmark,
  Flame,
  Scale,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildLeaguePowerMatrix,
  buildReverseTradePackages,
  evaluateTrade,
  findBuyLowSellHigh,
  findSmartTradeSuggestions,
} from '../../../shared/src/analytics/tradeEngine';
import type {
  NormalizedLeagueData,
  PlayoffScheduleReport,
  SavedTradeScenario,
} from '../../../shared/src/types';

const SCENARIOS_KEY = 'courtedge_trade_scenarios_v1';

interface Props {
  data: NormalizedLeagueData;
  teamId: number;
  playoffReport: PlayoffScheduleReport;
  onInspectPlayer: (playerId: number) => void;
}

export const TradeLabView: React.FC<Props> = ({
  data,
  teamId,
  playoffReport,
  onInspectPlayer,
}) => {
  const myTeam = data.teams.find((t) => t.id === teamId) ?? data.teams[0];
  const rivals = data.teams.filter((t) => t.id !== myTeam.id);
  const [partnerId, setPartnerId] = useState<number>(rivals[0]?.id ?? myTeam.id);
  const [myOutIds, setMyOutIds] = useState<number[]>([]);
  const [myInIds, setMyInIds] = useState<number[]>([]);
  const [customReplacementId, setCustomReplacementId] = useState<number>(0);
  const [includeMc, setIncludeMc] = useState<boolean>(true);
  const [reverseTargetKey, setReverseTargetKey] = useState<string>('');
  const [scenarios, setScenarios] = useState<SavedTradeScenario[]>(() => {
    try {
      const raw = localStorage.getItem(SCENARIOS_KEY);
      return raw ? (JSON.parse(raw) as SavedTradeScenario[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SCENARIOS_KEY, JSON.stringify(scenarios));
    } catch {
      // ignore
    }
  }, [scenarios]);

  const effectivePartner =
    rivals.find((t) => t.id === partnerId) ?? rivals[0] ?? myTeam;
  const isPoints = data.settings.isPointsLeague;
  const unit = isPoints ? 'FP/G' : 'Z';

  const powerMatrix = useMemo(() => buildLeaguePowerMatrix(data), [data]);
  const buyLowSellHigh = useMemo(() => findBuyLowSellHigh(data), [data]);
  const suggestions = useMemo(
    () => findSmartTradeSuggestions(myTeam.id, data, playoffReport),
    [myTeam.id, data, playoffReport]
  );

  const topAvailableFAs = useMemo(
    () =>
      [...data.freeAgents]
        .filter((p) => p.playProbability > 0)
        .sort((a, b) => b.blendedFPG - a.blendedFPG)
        .slice(0, 20),
    [data.freeAgents]
  );

  const evaluation = useMemo(() => {
    if (myOutIds.length === 0 && myInIds.length === 0) return null;
    return evaluateTrade(data, playoffReport, {
      myTeamId: myTeam.id,
      partnerTeamId: effectivePartner.id,
      myOutgoingIds: myOutIds,
      myIncomingIds: myInIds,
      customReplacementIds: customReplacementId > 0 ? [customReplacementId] : [],
      includeMonteCarloImpact: includeMc,
    });
  }, [
    data,
    playoffReport,
    myTeam.id,
    effectivePartner.id,
    myOutIds,
    myInIds,
    customReplacementId,
    includeMc,
  ]);

  // Reverse Trade Finder options (all rival players)
  const reversePackages = useMemo(() => {
    if (!reverseTargetKey) return [];
    const [pTeamIdStr, pIdStr] = reverseTargetKey.split(':');
    return buildReverseTradePackages(
      myTeam.id,
      Number(pIdStr),
      Number(pTeamIdStr),
      data,
      playoffReport
    );
  }, [reverseTargetKey, myTeam.id, data, playoffReport]);

  const toggleId = (
    id: number,
    list: number[],
    setter: React.Dispatch<React.SetStateAction<number[]>>
  ) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSaveScenario = () => {
    if (!evaluation) return;
    const sc: SavedTradeScenario = {
      id: `${Date.now()}`,
      name: `${evaluation.myOutgoing.map((p) => p.fullName.split(' ').pop()).join('+')} ↔ ${evaluation.myIncoming.map((p) => p.fullName.split(' ').pop()).join('+')}`,
      savedAt: new Date().toLocaleTimeString(),
      partnerTeamId: effectivePartner.id,
      partnerTeamName: effectivePartner.name,
      myOutgoingIds: myOutIds,
      myIncomingIds: myInIds,
      customReplacementIds: customReplacementId > 0 ? [customReplacementId] : [],
      netValueDelta: evaluation.netValueDelta,
      verdict: evaluation.verdict,
    };
    setScenarios((prev) => [sc, ...prev].slice(0, 8));
  };

  const statChartData = useMemo(() => {
    if (!evaluation) return [];
    return evaluation.statDeltas
      .filter((s) => Math.abs(s.delta) > 0.01)
      .slice(0, 10)
      .map((s) => ({
        abbrev: s.abbrev,
        delta: s.delta,
        isGood: s.isReverse ? s.delta < 0 : s.delta > 0,
      }));
  }, [evaluation]);

  return (
    <div className="space-y-5">
      {/* Interactive Trade Machine */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-orange-400" />
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                Pro Trade Machine (Click or Drag Players into Trays)
              </h2>
              <p className="text-xs text-slate-400">
                Custom waiver replacement, Monte Carlo Playoff/Title impact &amp; Opponent Acceptance meter
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-1 text-slate-300">
              <input
                type="checkbox"
                checked={includeMc}
                onChange={(e) => setIncludeMc(e.target.checked)}
                className="accent-orange-500"
              />
              Monte Carlo Impact
            </label>
            <span className="ml-2 text-slate-400">Partner:</span>
            <select
              value={effectivePartner.id}
              onChange={(e) => {
                setPartnerId(Number(e.target.value));
                setMyInIds([]);
              }}
              className="rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-slate-100"
            >
              {rivals.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.abbrev})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* My Roster */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = Number(e.dataTransfer.getData('text/courtedge-trade-my'));
              if (id > 0 && !myOutIds.includes(id)) setMyOutIds((p) => [...p, id]);
            }}
            className="rounded-lg border border-slate-800 bg-[#0E1420] p-3"
          >
            <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-orange-300">
              <span>You Send ({myTeam.name})</span>
              {myOutIds.length > 0 && (
                <button
                  onClick={() => setMyOutIds([])}
                  className="text-[10px] font-normal text-slate-400 hover:text-slate-200"
                >
                  Clear ({myOutIds.length})
                </button>
              )}
            </div>
            <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
              {myTeam.roster.map((p) => {
                const selected = myOutIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData('text/courtedge-trade-my', String(p.id))
                    }
                    onClick={() => toggleId(p.id, myOutIds, setMyOutIds)}
                    className={`flex cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-xs ${
                      selected
                        ? 'border border-orange-500/60 bg-orange-500/20 text-orange-100'
                        : 'text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    <span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectPlayer(p.id);
                        }}
                        className="font-bold hover:underline"
                      >
                        {p.fullName}
                      </button>{' '}
                      <span className="text-slate-400">
                        {p.position} · {p.proTeamAbbrev}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold">
                      {(isPoints ? p.blendedFPG : p.zScoreTotal).toFixed(1)} {unit}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Partner Roster */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = Number(e.dataTransfer.getData('text/courtedge-trade-opp'));
              if (id > 0 && !myInIds.includes(id)) setMyInIds((p) => [...p, id]);
            }}
            className="rounded-lg border border-slate-800 bg-[#0E1420] p-3"
          >
            <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-sky-300">
              <span>You Receive ({effectivePartner.name})</span>
              {myInIds.length > 0 && (
                <button
                  onClick={() => setMyInIds([])}
                  className="text-[10px] font-normal text-slate-400 hover:text-slate-200"
                >
                  Clear ({myInIds.length})
                </button>
              )}
            </div>
            <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
              {effectivePartner.roster.map((p) => {
                const selected = myInIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData('text/courtedge-trade-opp', String(p.id))
                    }
                    onClick={() => toggleId(p.id, myInIds, setMyInIds)}
                    className={`flex cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-xs ${
                      selected
                        ? 'border border-sky-500/60 bg-sky-500/20 text-sky-100'
                        : 'text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    <span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectPlayer(p.id);
                        }}
                        className="font-bold hover:underline"
                      >
                        {p.fullName}
                      </button>{' '}
                      <span className="text-slate-400">
                        {p.position} · {p.proTeamAbbrev}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold">
                      {(isPoints ? p.blendedFPG : p.zScoreTotal).toFixed(1)} {unit}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Custom Waiver Replacement Picker for uneven trades */}
        {myOutIds.length > myInIds.length && myInIds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs">
            <span className="font-semibold text-slate-300">
              Open Roster Spot Waiver Fill:
            </span>
            <select
              value={customReplacementId}
              onChange={(e) => setCustomReplacementId(Number(e.target.value))}
              className="rounded border border-slate-700 bg-[#121824] px-2.5 py-1 text-xs text-slate-100"
            >
              <option value={0}>Auto (Best Available FA)</option>
              {topAvailableFAs.map((fa) => (
                <option key={fa.id} value={fa.id}>
                  {fa.fullName} ({fa.position}, {fa.proTeamAbbrev} · {fa.blendedFPG.toFixed(1)} FP/G)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Evaluation Output */}
        {evaluation && (
          <div className="mt-4 space-y-4 rounded-xl border border-slate-700 bg-[#0B0F17] p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-slate-400">
                  Net Trade Verdict (with Waiver Replacement Adjustment)
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <span
                    className={`rounded px-2.5 py-1 text-xs font-bold ${
                      evaluation.verdict.includes('WIN')
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : evaluation.verdict === 'FAIR'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {evaluation.verdict.replace('_', ' ')}
                  </span>
                  <span className="tabular-nums text-lg font-bold text-slate-100">
                    {evaluation.netValueDelta >= 0 ? '+' : ''}
                    {evaluation.netValueDelta} {unit} ({evaluation.netValueDeltaPct >= 0 ? '+' : ''}
                    {evaluation.netValueDeltaPct}%)
                  </span>
                  <button
                    onClick={handleSaveScenario}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-orange-500/50 hover:text-orange-300"
                  >
                    <Bookmark className="h-3 w-3" /> Save Scenario
                  </button>
                </div>
                {/* Multi-window check */}
                <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400 tabular-nums">
                  <span>
                    Season Δ:{' '}
                    <strong className={evaluation.seasonDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {evaluation.seasonDelta >= 0 ? '+' : ''}{evaluation.seasonDelta}
                    </strong>
                  </span>
                  <span>
                    Last 15 Δ:{' '}
                    <strong className={evaluation.last15Delta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {evaluation.last15Delta >= 0 ? '+' : ''}{evaluation.last15Delta}
                    </strong>
                  </span>
                  <span>
                    Playoff Wks:{' '}
                    {Object.entries(evaluation.playoffWeekDeltas)
                      .map(([w, d]) => `W${w}: ${d >= 0 ? '+' : ''}${d}`)
                      .join(' · ')}
                  </span>
                </div>
              </div>

              {/* Opponent Acceptance Meter */}
              <div className="w-52 rounded-lg border border-slate-800 bg-[#121824] p-2.5 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Accept Likelihood</span>
                  <span className="font-bold text-slate-100">
                    {evaluation.opponentAcceptanceScore}% ({evaluation.opponentAcceptanceLabel})
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full ${
                      evaluation.opponentAcceptanceScore >= 65
                        ? 'bg-emerald-500'
                        : evaluation.opponentAcceptanceScore >= 45
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                    }`}
                    style={{ width: `${evaluation.opponentAcceptanceScore}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Monte Carlo Season & Matchup Impact */}
            {evaluation.matchupWinProbDelta !== undefined && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs tabular-nums">
                {[
                  ['This Wk Win % Δ', evaluation.matchupWinProbDelta],
                  ['Playoff Odds Δ', evaluation.playoffProbDelta ?? 0],
                  ['1st-Rd Bye Δ', evaluation.byeProbDelta ?? 0],
                  ['Title Odds Δ', evaluation.champProbDelta ?? 0],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded-lg border border-slate-800 bg-[#121824] p-2.5"
                  >
                    <div className="text-[10px] uppercase text-slate-400">{label}</div>
                    <div
                      className={`mt-0.5 text-base font-bold ${
                        Number(val) > 0
                          ? 'text-emerald-400'
                          : Number(val) < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {Number(val) > 0 ? '+' : ''}
                      {val}%
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Positional Depth Warnings */}
            {evaluation.positionalWarnings.length > 0 && (
              <div className="space-y-1">
                {evaluation.positionalWarnings.map((w, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 rounded border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {w}
                  </div>
                ))}
              </div>
            )}

            {/* Stat Category Impact BarChart */}
            {statChartData.length > 0 && (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="abbrev" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B0F17',
                        borderColor: '#334155',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="delta" name="Per-Game Δ" radius={[4, 4, 0, 0]}>
                      {statChartData.map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={entry.isGood ? '#10B981' : '#F43F5E'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reverse Trade Builder ("Target Any Star") + Saved Scenarios */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Target className="h-4 w-4 text-orange-400" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Reverse Trade Builder (Target Any Star)
            </h3>
          </div>
          <select
            value={reverseTargetKey}
            onChange={(e) => setReverseTargetKey(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100"
          >
            <option value="">Select any rival player to generate fair offers...</option>
            {rivals.map((r) => (
              <optgroup key={r.id} label={`${r.name} (${r.abbrev})`}>
                {[...r.roster]
                  .sort((a, b) => b.blendedFPG - a.blendedFPG)
                  .map((p) => (
                    <option key={p.id} value={`${r.id}:${p.id}`}>
                      {p.fullName} ({p.position}, {p.blendedFPG.toFixed(1)} FP/G)
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>

          <div className="mt-3 space-y-2">
            {reverseTargetKey && reversePackages.length === 0 && (
              <p className="text-xs text-slate-400">
                No balanced 1-for-1 or 2-for-1 offers found for that target.
              </p>
            )}
            {reversePackages.map((pkg, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] p-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-100">
                    Send{' '}
                    <span className="text-orange-300">
                      {pkg.offerPlayers.map((p) => p.fullName).join(' + ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">{pkg.rationale}</div>
                </div>
                <button
                  onClick={() => {
                    setPartnerId(pkg.partnerTeamId);
                    setMyOutIds(pkg.offerPlayers.map((p) => p.id));
                    setMyInIds([pkg.targetPlayer.id]);
                  }}
                  className="rounded bg-orange-500/20 px-2.5 py-1 font-semibold text-orange-300 hover:bg-orange-500/30"
                >
                  Load
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <div className="mb-3 flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Saved Trade Scenarios ({scenarios.length})
            </h3>
          </div>
          {scenarios.length === 0 ? (
            <p className="text-xs text-slate-400">
              Build a trade above and click &quot;Save Scenario&quot; to bookmark and compare offers.
            </p>
          ) : (
            <div className="space-y-2">
              {scenarios.map((sc) => (
                <div
                  key={sc.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-100">{sc.name}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      vs {sc.partnerTeamName} · {sc.netValueDelta >= 0 ? '+' : ''}
                      {sc.netValueDelta} {unit} ({sc.verdict.replace('_', ' ')})
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setPartnerId(sc.partnerTeamId);
                        setMyOutIds(sc.myOutgoingIds);
                        setMyInIds(sc.myIncomingIds);
                        setCustomReplacementId(sc.customReplacementIds[0] ?? 0);
                      }}
                      className="rounded bg-slate-800 px-2 py-1 font-semibold text-sky-300 hover:bg-slate-700"
                    >
                      Load
                    </button>
                    <button
                      onClick={() =>
                        setScenarios((prev) => prev.filter((x) => x.id !== sc.id))
                      }
                      className="p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Smart Trade Suggestions + Buy-Low / Sell-High */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <ArrowLeftRight className="h-4 w-4 text-emerald-400" />
            Smart Trade Targets
          </h3>
          {suggestions.length === 0 ? (
            <p className="text-xs text-slate-400">No high-edge 1-for-1 swaps detected right now.</p>
          ) : (
            <div className="space-y-2">
              {suggestions.map((s, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-800 bg-[#0E1420] p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-semibold text-slate-100">
                    <span>
                      Send <span className="text-rose-300">{s.givePlayer.fullName}</span> → Get{' '}
                      <span className="text-emerald-300">{s.receivePlayer.fullName}</span>
                    </span>
                    <button
                      onClick={() => {
                        setPartnerId(s.partnerTeamId);
                        setMyOutIds([s.givePlayer.id]);
                        setMyInIds([s.receivePlayer.id]);
                      }}
                      className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-orange-300 hover:bg-slate-700"
                    >
                      Test
                    </button>
                  </div>
                  <p className="mt-1 text-slate-400">{s.rationale}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
            <Flame className="h-4 w-4 text-orange-400" />
            Buy-Low / Sell-High Momentum Board
          </h3>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {buyLowSellHigh.map((c) => (
              <div
                key={c.player.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        c.signal === 'BUY_LOW'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {c.signal.replace('_', ' ')}
                    </span>
                    <button
                      onClick={() => onInspectPlayer(c.player.id)}
                      className="font-bold text-slate-100 hover:text-orange-300"
                    >
                      {c.player.fullName}
                    </button>
                    <span className="text-slate-400">({c.teamName})</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{c.reason}</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-bold text-slate-200">
                    {c.recentValue} <span className="text-slate-500">vs</span> {c.seasonValue}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* League Activity & Rival Tendencies */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
            Rival Streaming Tendencies
          </h3>
          <div className="space-y-2 text-xs tabular-nums">
            {[...data.teams]
              .sort((a, b) => b.acquisitionsUsedSeason - a.acquisitionsUsedSeason)
              .map((t) => {
                const tag =
                  t.acquisitionsUsedSeason >= 15
                    ? 'SHARK'
                    : t.acquisitionsUsedSeason >= 6
                      ? 'ACTIVE'
                      : 'PASSIVE';
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2"
                  >
                    <div>
                      <strong className="text-slate-100">{t.name}</strong>{' '}
                      <span className="text-slate-400">({t.abbrev})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300">
                        {t.acquisitionsUsedSeason} season adds
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          tag === 'SHARK'
                            ? 'bg-rose-500/20 text-rose-300'
                            : tag === 'ACTIVE'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {tag}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-200">
            Recent League Activity ({data.transactions.length})
          </h3>
          {data.transactions.length === 0 ? (
            <p className="text-xs text-slate-400">
              Click Refresh on live data to load recent league transactions from ESPN.
            </p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {data.transactions.slice(0, 12).map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-200">{tx.teamName}</span>
                    <span className="text-[10px] text-slate-400">
                      {tx.type} · {tx.date ? new Date(tx.date).toLocaleDateString() : ''}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px]">
                    {tx.addedPlayerNames.length > 0 && (
                      <span className="text-emerald-300">
                        +{tx.addedPlayerNames.join(', ')}
                      </span>
                    )}
                    {tx.droppedPlayerNames.length > 0 && (
                      <span className="ml-2 text-rose-300">
                        -{tx.droppedPlayerNames.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* League Power Matrix */}
      <div className="rounded-xl border border-slate-800 bg-[#121824] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-200">
          <Trophy className="h-4 w-4 text-amber-400" />
          League Power Matrix
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-2">Rank</th>
                <th className="py-2 pr-2">Team</th>
                <th className="py-2 pr-2 text-right">
                  {isPoints ? 'Roster FP/G Sum' : 'Total Z'}
                </th>
                <th className="py-2 pr-2 text-right">Est Weekly FP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {powerMatrix.map((row) => (
                <tr
                  key={row.teamId}
                  className={
                    row.teamId === myTeam.id
                      ? 'bg-orange-500/10 font-semibold text-orange-200'
                      : 'hover:bg-slate-800/30'
                  }
                >
                  <td className="py-2 pr-2 font-bold">#{row.rank}</td>
                  <td className="py-2 pr-2">
                    {row.teamName}{' '}
                    <span className="text-slate-400">({row.abbrev})</span>
                  </td>
                  <td className="py-2 pr-2 text-right font-bold">
                    {row.overallScore}
                  </td>
                  <td className="py-2 pr-2 text-right text-slate-300">
                    {row.weeklyProjectedFPG}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
