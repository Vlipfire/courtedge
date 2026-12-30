import {
  Activity,
  Compass,
  LayoutDashboard,
  Moon,
  Newspaper,
  RefreshCw,
  Scale,
  Settings2,
  Sparkles,
  Sun,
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
import { CardDeck } from '../CardDeck';
import { MobileInstallBanner } from '../MobileInstallBanner';
import { NavRail, type NavItem } from '../NavRail';
import { NflCommandCenterView } from './NflCommandCenterView';
import { NflConnectModal } from './NflConnectModal';
import { NflDynastyAuditView } from './NflDynastyAuditView';
import { NflMatchupView } from './NflMatchupView';
import {
  fetchNflStatuses,
  withLiveStatus,
  type NflPlayerStatus,
} from '../../../../shared/src/nfl/nflScouting';
import { NflNewsView } from './NflNewsView';
import { NflPlayerInspectorModal } from './NflPlayerInspectorModal';
import { NflTradeLabView } from './NflTradeLabView';
import { NflWaiverView } from './NflWaiverView';
import {
  applyAtmosphericTheme,
  pickAtmosphericPalette,
  type ThemeMode,
} from '../../theme/atmosphericTheme';

type NflTab = 'command' | 'news' | 'audit' | 'trade' | 'matchup' | 'waiver';

const NFL_NAV_ITEMS: NavItem<NflTab>[] = [
  { key: 'command', label: 'Home', icon: LayoutDashboard },
  { key: 'news', label: 'News', icon: Newspaper },
  { key: 'audit', label: 'Audit', icon: Compass },
  { key: 'trade', label: 'Trades', icon: Scale },
  { key: 'matchup', label: 'Matchup', icon: Swords },
  { key: 'waiver', label: 'Waivers', icon: Sparkles },
];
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
  themeMode: ThemeMode;
  onToggleTheme: () => void;
}

export const NflWorkspace: React.FC<Props> = ({
  sportSwitcher,
  themeMode,
  onToggleTheme,
}) => {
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

  // Live injury status for the two teams in this week's matchup.
  const [liveStatus, setLiveStatus] = useState<Record<string, NflPlayerStatus>>({});
  useEffect(() => {
    if (!rawData || rawData.platform !== 'sleeper') return;
    let stale = false;
    const mine = rawData.teams.some((t) => t.rosterId === prefs.selectedRosterId)
      ? prefs.selectedRosterId
      : rawData.teams[0]?.rosterId;
    const sides = rawData.matchups.find((m) => m.sides.some((s) => s.rosterId === mine))?.sides ?? [];
    const rosters = new Set([mine, ...sides.map((s) => s.rosterId)]);
    const players = rawData.teams.filter((t) => rosters.has(t.rosterId)).flatMap((t) => t.players);
    fetchNflStatuses(rawData, players).then(
      (r) => !stale && setLiveStatus((prev) => ({ ...prev, ...r })),
      () => {} // keep the bundled status; the News tab reports the problem
    );
    return () => {
      stale = true;
    };
  }, [rawData, prefs.selectedRosterId]);

  const data = useMemo(() => {
    if (!rawData) return null;
    const cloned: NflNormalizedLeagueData = {
      ...rawData,
      teams: rawData.teams.map((t) => ({
        ...t,
        players: t.players.map((p) => ({ ...withLiveStatus(p, liveStatus[p.id]) })),
        picks: t.picks.map((pk) => ({ ...pk })),
      })),
      freeAgents: rawData.freeAgents.map((p) => ({ ...p })),
    };
    return applyNflValuations(cloned, customMarketValues);
  }, [rawData, customMarketValues, liveStatus]);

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

  const activeTeamName = data?.teams.find((t) => t.rosterId === activeRosterId)?.teamName;

  useEffect(() => {
    applyAtmosphericTheme(
      pickAtmosphericPalette('nfl', activeTeamName ?? activeRosterId),
      themeMode
    );
  }, [activeTeamName, activeRosterId, themeMode]);

  return (
    <div className="ce-ambient-shell min-h-screen md:pl-22">
      <NavRail items={NFL_NAV_ITEMS} active={activeTab} onSelect={setActiveTab} accent="emerald" />
      <header
        className="safe-top sticky top-0 z-30 backdrop-blur-xl"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--ce-wash-top) 78%, transparent)',
          borderBottom: '1px solid var(--ce-border)',
        }}
      >
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 md:gap-3 md:px-5 md:py-3">
          <div className="flex items-center gap-3">
            {sportSwitcher}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="ce-serif text-lg font-bold tracking-tight text-[var(--ce-ink)]">
                  GridironEdge
                </h1>
                {data && (
                  <span
                    className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{
                      backgroundColor: 'var(--ce-accent-soft)',
                      color: 'var(--ce-accent-ink)',
                    }}
                  >
                    {data.mode} · {data.platform.toUpperCase()}
                  </span>
                )}
              </div>
              {data && (
                <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--ce-ink-secondary)]">
                  <span>
                    {data.name} · Wk {data.currentWeek}
                    {data.tePremium > 0 ? ` · ${1 + data.tePremium}PPR TEP` : ''}
                  </span>
                  <span
                    className="hidden rounded-full px-2 py-0.5 text-[10px] font-semibold md:inline"
                    style={{
                      backgroundColor: 'var(--ce-accent-soft)',
                      color: 'var(--ce-accent-ink)',
                    }}
                  >
                    Values:{' '}
                    {data.valuationSource === 'custom'
                      ? 'Custom CSV'
                      : data.valuationSource === 'fantasycalc'
                        ? 'FantasyCalc'
                        : 'Model'}
                  </span>
                  <span
                    className="hidden rounded-full px-2 py-0.5 text-[10px] font-semibold md:inline"
                    style={{
                      backgroundColor: 'var(--ce-surface-solid)',
                      color: 'var(--ce-ink-secondary)',
                      border: '1px solid var(--ce-border)',
                    }}
                  >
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

          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
            {/* Dynasty / Redraft Lens Switch */}
            <div
              className="flex rounded-full p-0.5 text-[11px] font-semibold shadow-2xs"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                border: '1px solid var(--ce-border)',
              }}
            >
              <button
                onClick={() => setPrefs((p) => ({ ...p, lens: 'DYNASTY' }))}
                className="rounded-full px-2.5 py-1 transition-all"
                style={
                  prefs.lens === 'DYNASTY'
                    ? { backgroundColor: 'var(--ce-accent)', color: themeMode === 'dark' ? '#131915' : '#FFFCF4' }
                    : { color: 'var(--ce-ink-secondary)' }
                }
              >
                Dynasty
              </button>
              <button
                onClick={() => setPrefs((p) => ({ ...p, lens: 'REDRAFT' }))}
                className="rounded-full px-2.5 py-1 transition-all"
                style={
                  prefs.lens === 'REDRAFT'
                    ? { backgroundColor: 'var(--ce-accent)', color: themeMode === 'dark' ? '#131915' : '#FFFCF4' }
                    : { color: 'var(--ce-ink-secondary)' }
                }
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
                className="min-h-11 min-w-0 flex-1 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-2xs md:min-h-0 md:flex-none focus:outline-none"
                style={{
                  backgroundColor: 'var(--ce-surface-solid)',
                  color: 'var(--ce-ink)',
                  border: '1px solid var(--ce-border)',
                }}
              >
                {data.teams.map((t) => (
                  <option key={t.rosterId} value={t.rosterId}>
                    {t.teamName} ({t.wins}-{t.losses})
                  </option>
                ))}
              </select>
            )}

            <div
              className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium shadow-2xs tabular-nums md:flex"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                color: 'var(--ce-ink-secondary)',
                border: '1px solid var(--ce-border)',
              }}
            >
              <Activity className="h-3.5 w-3.5" style={{ color: 'var(--ce-accent)' }} />
              <span>API: {apiCalls}</span>
              {data && <span className="uppercase opacity-75">· {data.source}</span>}
            </div>

            <button
              onClick={onToggleTheme}
              aria-label={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={themeMode === 'dark' ? 'Light mode' : 'Dark mode'}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 shadow-2xs transition-opacity hover:opacity-80 md:min-h-0 md:min-w-0"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                color: 'var(--ce-ink)',
                border: '1px solid var(--ce-border)',
              }}
            >
              {themeMode === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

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
              aria-label="Refresh"
              className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-2xs md:min-h-0 md:min-w-0"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                color: 'var(--ce-ink)',
                border: '1px solid var(--ce-border)',
              }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Refresh</span>
            </button>

            <button
              onClick={() => setConnectOpen(true)}
              aria-label="League settings"
              className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-2xs md:min-h-0 md:min-w-0"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                color: 'var(--ce-ink)',
                border: '1px solid var(--ce-border)',
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">League</span>
            </button>
          </div>
        </div>

      </header>

      <main className="mx-auto max-w-[1600px] px-3 py-4 pb-32 md:px-5 md:py-6 md:pb-10">
        <MobileInstallBanner />
        {warning && (
          <div className="mb-4 rounded-2xl border border-[#A16207]/20 bg-[#FEF7E6] px-4 py-3 text-xs font-medium text-[#854D0E]">
            {warning}
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-2xl border border-[#C62839]/25 bg-[#FDEEEF] px-4 py-3 text-sm text-[#9F1239]">
            <strong>Connection Error:</strong> {error}
          </div>
        )}

        {loading && !data ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-[#5B616E]">
            <RefreshCw className="h-7 w-7 animate-spin text-[#1B6B4A]" />
            <p className="text-sm font-medium">Loading NFL League {prefs.leagueId}...</p>
          </div>
        ) : data && audit && lineupAudit && matchup && waiver ? (
          <CardDeck
            items={NFL_NAV_ITEMS}
            activeKey={activeTab}
            onSelect={setActiveTab}
            accent="emerald"
            subtitle={activeTeamName}
          >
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
                onInspectPlayer={setInspectedPlayerId}
              />
            )}
            {activeTab === 'news' && (
              <NflNewsView
                key={`${data.leagueId}-${activeRosterId}`}
                data={data}
                rosterId={activeRosterId}
                onInspectPlayer={setInspectedPlayerId}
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
                onInspectPlayer={setInspectedPlayerId}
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
          </CardDeck>
        ) : null}
      </main>

      <NflPlayerInspectorModal
        player={inspectedPlayer}
        data={data}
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

    </div>
  );
};
