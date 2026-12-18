import {
  Activity,
  Compass,
  LayoutDashboard,
  RefreshCw,
  Scale,
  Settings2,
  Sparkles,
  Swords,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  getNflSessionApiCalls,
  loadEspnFootballLeague,
  loadSleeperLeague,
} from '../../../../shared/src/nfl/nflClient';
import {
  DEFAULT_NFL_SEASON,
  DEFAULT_SLEEPER_LEAGUE_ID,
} from '../../../../shared/src/nfl/nflConstants';
import {
  auditNflLineup,
  simulateNflMatchup,
} from '../../../../shared/src/nfl/nflMatchupEngine';
import { buildNflRosterAudit } from '../../../../shared/src/nfl/nflRosterAuditEngine';
import type {
  NflNormalizedLeagueData,
  NflUserPreferences,
} from '../../../../shared/src/nfl/nflTypes';
import { applyNflValuations } from '../../../../shared/src/nfl/nflValuationEngine';
import { buildNflWaiverReport } from '../../../../shared/src/nfl/nflWaiverEngine';
import type { InjuryOverride } from '../../../../shared/src/types';
import { MobileInstallBanner } from '../MobileInstallBanner';
import { NflCommandCenterView } from './NflCommandCenterView';
import { NflConnectModal } from './NflConnectModal';
import { NflDynastyAuditView } from './NflDynastyAuditView';
import { NflMatchupView } from './NflMatchupView';
import { NflPlayerInspectorModal } from './NflPlayerInspectorModal';
import { NflTradeLabView } from './NflTradeLabView';
import { NflWaiverView } from './NflWaiverView';

type NflTab = 'command' | 'audit' | 'trade' | 'matchup' | 'waiver';
const NFL_PREFS_KEY = 'gridironedge_prefs_v1';
const NFL_CUSTOM_VALS_KEY = 'gridironedge_custom_vals_v1';
const NFL_NOTES_KEY = 'gridironedge_notes_v1';

function loadNflPrefs(): NflUserPreferences {
  try {
    const raw = localStorage.getItem(NFL_PREFS_KEY);
    if (raw) return JSON.parse(raw) as NflUserPreferences;
  } catch {
    // ignore
  }
  return {
    platform: 'sleeper',
    leagueId: DEFAULT_SLEEPER_LEAGUE_ID,
    espnSeason: Number(DEFAULT_NFL_SEASON),
    selectedRosterId: 1,
    lens: 'DYNASTY',
    redraftDemo: false,
  };
}

interface Props {
  sportSwitcher: React.ReactNode;
}

export const NflWorkspace: React.FC<Props> = ({ sportSwitcher }) => {
  const [prefs, setPrefs] = useState<NflUserPreferences>(loadNflPrefs);
  const [activeTab, setActiveTab] = useState<NflTab>('command');
  const [rawData, setRawData] = useState<NflNormalizedLeagueData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [warning, setWarning] = useState<string>('');
  const [apiCalls, setApiCalls] = useState<number>(0);
  const [connectOpen, setConnectOpen] = useState<boolean>(false);
  const [injuryOverrides, setInjuryOverrides] = useState<Record<string, InjuryOverride>>({});
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [customMarketValues, setCustomMarketValues] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(NFL_CUSTOM_VALS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [nflNotes, setNflNotes] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(NFL_NOTES_KEY);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(NFL_CUSTOM_VALS_KEY, JSON.stringify(customMarketValues));
    } catch {
      // ignore
    }
  }, [customMarketValues]);

  useEffect(() => {
    try {
      localStorage.setItem(NFL_NOTES_KEY, JSON.stringify(nflNotes));
    } catch {
      // ignore
    }
  }, [nflNotes]);

  useEffect(() => {
    try {
      localStorage.setItem(NFL_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  const fetchNfl = async (
    platform: NflUserPreferences['platform'],
    leagueId: string,
    espnSeason: number,
    redraftDemo: boolean,
    forceRefresh = false
  ) => {
    setLoading(true);
    setError('');
    setWarning('');
    try {
      const res =
        platform === 'espn'
          ? await loadEspnFootballLeague(Number(leagueId), espnSeason, {
              forceRefresh,
            })
          : await loadSleeperLeague(leagueId, { forceRefresh, redraftDemo });

      setRawData(res.data);
      if (res.warning) setWarning(res.warning);
      setApiCalls(getNflSessionApiCalls());
      setPrefs((prev) => {
        const exists = res.data.teams.some(
          (t) => t.rosterId === prev.selectedRosterId
        );
        return {
          ...prev,
          platform,
          leagueId,
          espnSeason,
          redraftDemo,
          lens: res.data.mode === 'REDRAFT' ? 'REDRAFT' : prev.lens,
          selectedRosterId: exists
            ? prev.selectedRosterId
            : (res.data.teams[0]?.rosterId ?? 1),
        };
      });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load NFL league.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNfl(
      prefs.platform,
      prefs.leagueId,
      prefs.espnSeason,
      prefs.redraftDemo,
      false
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = useMemo(() => {
    if (!rawData) return null;
    const cloned: NflNormalizedLeagueData = {
      ...rawData,
      teams: rawData.teams.map((t) => ({
        ...t,
        players: t.players.map((p) => ({ ...p })),
        picks: t.picks.map((pk) => ({ ...pk })),
      })),
      freeAgents: rawData.freeAgents.map((p) => ({ ...p })),
    };
    return applyNflValuations(cloned, customMarketValues);
  }, [rawData, customMarketValues]);

  const inspectedPlayer = useMemo(() => {
    if (!data || !inspectedPlayerId) return null;
    for (const t of data.teams) {
      const found = t.players.find((p) => p.id === inspectedPlayerId);
      if (found) return found;
    }
    return data.freeAgents.find((p) => p.id === inspectedPlayerId) ?? null;
  }, [data, inspectedPlayerId]);

  const activeRosterId = useMemo(() => {
    if (!data) return prefs.selectedRosterId;
    return data.teams.some((t) => t.rosterId === prefs.selectedRosterId)
      ? prefs.selectedRosterId
      : (data.teams[0]?.rosterId ?? 1);
  }, [data, prefs.selectedRosterId]);

  const audit = useMemo(
    () => (data ? buildNflRosterAudit(activeRosterId, data) : null),
    [data, activeRosterId]
  );

  const lineupAudit = useMemo(
    () => (data ? auditNflLineup(activeRosterId, data, injuryOverrides) : null),
    [data, activeRosterId, injuryOverrides]
  );

  const matchup = useMemo(
    () =>
      data
        ? simulateNflMatchup(activeRosterId, data, { injuryOverrides })
        : null,
    [data, activeRosterId, injuryOverrides]
  );

  const waiver = useMemo(
    () => (data ? buildNflWaiverReport(activeRosterId, data) : null),
    [data, activeRosterId]
  );

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <header className="safe-top sticky top-0 z-30 border-b border-slate-800 bg-[#0B0F17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            {sportSwitcher}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-slate-100">
                  GridironEdge
                </h1>
                {data && (
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {data.mode} · {data.platform.toUpperCase()}
                  </span>
                )}
              </div>
              {data && (
                <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-400">
                  <span>
                    {data.name} · Wk {data.currentWeek}
                    {data.tePremium > 0 ? ` · ${1 + data.tePremium}PPR TEP` : ''}
                  </span>
                  <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Values:{' '}
                    {data.valuationSource === 'custom'
                      ? 'Custom CSV'
                      : data.valuationSource === 'fantasycalc'
                        ? 'FantasyCalc'
                        : 'Model'}
                  </span>
                  <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                    Scoring:{' '}
                    {data.scoringSource === 'sleeper-exact'
                      ? 'Sleeper Exact'
                      : data.scoringSource === 'espn-exact'
                        ? 'ESPN Exact'
                        : 'Model'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dynasty / Redraft Lens Switch */}
            <div className="flex rounded-lg border border-slate-700 bg-[#121824] p-0.5 text-[11px] font-bold">
              <button
                onClick={() => setPrefs((p) => ({ ...p, lens: 'DYNASTY' }))}
                className={`rounded px-2 py-1 ${
                  prefs.lens === 'DYNASTY'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400'
                }`}
              >
                Dynasty
              </button>
              <button
                onClick={() => setPrefs((p) => ({ ...p, lens: 'REDRAFT' }))}
                className={`rounded px-2 py-1 ${
                  prefs.lens === 'REDRAFT'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400'
                }`}
              >
                Redraft
              </button>
            </div>

            {data && (
              <select
                aria-label="Select your NFL team"
                value={activeRosterId}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    selectedRosterId: Number(e.target.value),
                  }))
                }
                className="rounded-lg border border-slate-700 bg-[#121824] px-3 py-1.5 text-xs font-semibold text-slate-100"
              >
                {data.teams.map((t) => (
                  <option key={t.rosterId} value={t.rosterId}>
                    {t.teamName} ({t.wins}-{t.losses})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#121824] px-2.5 py-1.5 text-[11px] text-slate-400 tabular-nums">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              <span>API: {apiCalls}</span>
              {data && <span className="uppercase text-slate-500">· {data.source}</span>}
            </div>

            <button
              onClick={() =>
                fetchNfl(
                  prefs.platform,
                  prefs.leagueId,
                  prefs.espnSeason,
                  prefs.redraftDemo,
                  true
                )
              }
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#121824] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              onClick={() => setConnectOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#121824] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300"
            >
              <Settings2 className="h-3.5 w-3.5" />
              League
            </button>
          </div>
        </div>

        <div className="mx-auto hidden max-w-7xl items-center gap-1 overflow-x-auto px-4 md:flex">
          {(
            [
              ['command', 'Command Center', LayoutDashboard],
              ['audit', 'Dynasty Audit & Picks', Compass],
              ['trade', 'Trade & Pick Lab', Scale],
              ['matchup', 'Weekly Matchup', Swords],
              ['waiver', 'Waivers & Stashes', Sparkles],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                activeTab === key
                  ? 'border-emerald-500 text-emerald-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-4 pb-24 md:px-4 md:py-5 md:pb-8">
        <MobileInstallBanner />
        {warning && (
          <div className="mb-4 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            {warning}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <strong>Connection Error:</strong> {error}
          </div>
        )}

        {loading && !data ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-slate-400">
            <RefreshCw className="h-7 w-7 animate-spin text-emerald-400" />
            <p className="text-sm">Loading NFL League {prefs.leagueId}...</p>
          </div>
        ) : data && audit && lineupAudit && matchup && waiver ? (
          <>
            {activeTab === 'command' && (
              <NflCommandCenterView
                data={data}
                rosterId={activeRosterId}
                lens={prefs.lens}
                audit={audit}
                lineupAudit={lineupAudit}
                matchup={matchup}
                waiver={waiver}
                onNavigate={(t) => setActiveTab(t)}
              />
            )}
            {activeTab === 'audit' && (
              <NflDynastyAuditView
                data={data}
                rosterId={activeRosterId}
                audit={audit}
                onInspectPlayer={setInspectedPlayerId}
              />
            )}
            {activeTab === 'trade' && (
              <NflTradeLabView
                data={data}
                rosterId={activeRosterId}
                audit={audit}
              />
            )}
            {activeTab === 'matchup' && (
              <NflMatchupView
                data={data}
                rosterId={activeRosterId}
                matchup={matchup}
                injuryOverrides={injuryOverrides}
                onToggleOverride={(pid, mode) =>
                  setInjuryOverrides((prev) => ({ ...prev, [pid]: mode }))
                }
                onClearOverrides={() => setInjuryOverrides({})}
              />
            )}
            {activeTab === 'waiver' && (
              <NflWaiverView
                data={data}
                rosterId={activeRosterId}
                waiver={waiver}
                defaultLens={prefs.lens}
                onInspectPlayer={setInspectedPlayerId}
              />
            )}
          </>
        ) : null}
      </main>

      <NflPlayerInspectorModal
        player={inspectedPlayer}
        note={inspectedPlayer ? (nflNotes[inspectedPlayer.id] ?? '') : ''}
        onClose={() => setInspectedPlayerId(null)}
        onSaveNote={(pid, note) =>
          setNflNotes((prev) => ({ ...prev, [pid]: note }))
        }
      />

      <NflConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        currentLeagueId={prefs.leagueId}
        currentPlatform={prefs.platform}
        redraftDemo={prefs.redraftDemo}
        customMarketCount={Object.keys(customMarketValues).length}
        onConnectSleeper={(lid, rd) => fetchNfl('sleeper', lid, prefs.espnSeason, rd, false)}
        onConnectEspn={(lid, sid) => fetchNfl('espn', String(lid), sid, false, false)}
        onImportCustomValues={setCustomMarketValues}
        onClearCustomValues={() => setCustomMarketValues({})}
      />

      {/* Native-Style Mobile Bottom Tab Bar (NFL) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-800 bg-[#0B0F17]/95 backdrop-blur-lg md:hidden">
        {(
          [
            ['command', 'Home', LayoutDashboard],
            ['audit', 'Audit', Compass],
            ['trade', 'Trade', Scale],
            ['matchup', 'Matchup', Swords],
            ['waiver', 'Waivers', Sparkles],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold ${
              activeTab === key ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
