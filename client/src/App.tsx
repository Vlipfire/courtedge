import { withPendingMoves } from '../../shared/src/pendingMoves';
import {
  Activity,
  CalendarCheck2,
  CalendarRange,
  ClipboardCheck,
  GitCompare,
  LayoutDashboard,
  Moon,
  Newspaper,
  Radio,
  RefreshCw,
  Scale,
  Settings2,
  Sparkles,
  Sun,
  Swords,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { auditDailyLineup } from '../../shared/src/analytics/lineupEngine';
import { simulateMatchup } from '../../shared/src/analytics/matchupEngine';
import { buildPlayoffScheduleReport } from '../../shared/src/analytics/playoffEngine';
import { simulateSeasonAndPlayoffs } from '../../shared/src/analytics/seasonSimEngine';
import { buildStreamingPlan } from '../../shared/src/analytics/streamingEngine';
import { applyValuations } from '../../shared/src/analytics/valuationEngine';
import {
  DEFAULT_LEAGUE_ID,
  DEFAULT_SEASON_ID,
} from '../../shared/src/constants';
import {
  clearLeagueCache,
  getSessionApiCalls,
  loadLeagueData,
  searchEspnFreeAgentsByName,
} from '../../shared/src/espnBrowserClient';
import { normalizeEspnBundle } from '../../shared/src/normalizer';
import type {
  InjuryOverride,
  LiveMatchupContext,
  NormalizedLeagueData,
  NormalizedPlayer,
  RawEspnBundle,
  ScheduledRosterMove,
  UserPreferences,
} from '../../shared/src/types';
import { CardDeck } from './components/CardDeck';
import { CommandCenterView } from './components/CommandCenterView';
import { ConnectModal } from './components/ConnectModal';
import { AddDropModal } from './components/AddDropModal';
import { LineupEditorView } from './components/LineupEditorView';
import { LiveGameDayView } from './components/LiveGameDayView';
import { NavRail, type NavItem } from './components/NavRail';
import { NewsView } from './components/NewsView';
import { MatchupWarRoomView } from './components/MatchupWarRoomView';
import { MobileInstallBanner } from './components/MobileInstallBanner';
import { PlayerCompareModal } from './components/PlayerCompareModal';
import { PlayerInspectorModal } from './components/PlayerInspectorModal';
import { PlayoffPlannerView } from './components/PlayoffPlannerView';
import type { StagedRosterSwap } from './components/RosterSwapSandbox';
import { StreamingOptimizerView } from './components/StreamingOptimizerView';
import { TradeLabView } from './components/TradeLabView';
import { WeekPlannerView } from './components/WeekPlannerView';
import {
  EspnNative,
  findMyMembership,
  isNativeApp,
  type EspnMembership,
  type OpenTarget,
} from './native/espnNative';
import { usePullToRefresh } from './native/usePullToRefresh';
import { NflWorkspace } from './components/nfl/NflWorkspace';
import {
  applyAtmosphericTheme,
  loadThemeMode,
  pickAtmosphericPalette,
  saveThemeMode,
  type ThemeMode,
} from './theme/atmosphericTheme';

type SportKey = 'nba' | 'nfl';
type TabKey = 'live' | 'news' | 'lineup' | 'command' | 'matchup' | 'planner' | 'streaming' | 'trade' | 'playoffs';

const NAV_ITEMS: NavItem<TabKey>[] = [
  { key: 'command', label: 'Home', icon: LayoutDashboard },
  { key: 'live', label: 'Live', icon: Radio },
  ...(isNativeApp ? [{ key: 'lineup' as const, label: 'Lineup', icon: ClipboardCheck }] : []),
  { key: 'news', label: 'News', icon: Newspaper },
  { key: 'matchup', label: 'Matchup', icon: Swords },
  { key: 'planner', label: 'Planner', icon: CalendarCheck2 },
  { key: 'streaming', label: 'Waivers', icon: Sparkles },
  { key: 'trade', label: 'Trades', icon: Scale },
  { key: 'playoffs', label: 'Playoffs', icon: CalendarRange },
];

const PREFS_KEY = 'courtedge_prefs_v1';
const SPORT_KEY = 'courtedge_active_sport_v1';
const NOTES_KEY = 'courtedge_player_notes_v1';

function loadPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return JSON.parse(raw) as UserPreferences;
  } catch {
    // ignore
  }
  return {
    leagueId: DEFAULT_LEAGUE_ID,
    seasonId: DEFAULT_SEASON_ID,
    selectedTeamId: 1,
    puntStats: [],
    watchlistIds: [],
    demoMode: 'none',
  };
}

export default function App() {
  const [sport, setSport] = useState<SportKey>(() => {
    try {
      return localStorage.getItem(SPORT_KEY) === 'nfl' ? 'nfl' : 'nba';
    } catch {
      return 'nba';
    }
  });
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadThemeMode);
  const [prefs, setPrefs] = useState<UserPreferences>(loadPrefs);

  const toggleThemeMode = () => {
    setThemeMode((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      saveThemeMode(next);
      return next;
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem(SPORT_KEY, sport);
    } catch {
      // ignore
    }
  }, [sport]);

  const sportSwitcher = (
    <div
      className="flex shrink-0 rounded-full p-0.5 text-xs font-semibold shadow-2xs"
      style={{
        backgroundColor: 'var(--ce-surface-solid)',
        border: '1px solid var(--ce-border)',
      }}
    >
      <button
        onClick={() => setSport('nba')}
        className="whitespace-nowrap rounded-full px-3 py-1.5 transition-all"
        style={
          sport === 'nba'
            ? { backgroundColor: 'var(--ce-accent)', color: themeMode === 'dark' ? '#191611' : '#FFFCF4' }
            : { color: 'var(--ce-ink-secondary)' }
        }
      >
        🏀 NBA
      </button>
      <button
        onClick={() => setSport('nfl')}
        className="whitespace-nowrap rounded-full px-3 py-1.5 transition-all"
        style={
          sport === 'nfl'
            ? { backgroundColor: 'var(--ce-accent)', color: themeMode === 'dark' ? '#191611' : '#FFFCF4' }
            : { color: 'var(--ce-ink-secondary)' }
        }
      >
        🏈 NFL
      </button>
    </div>
  );
  const [activeTab, setActiveTab] = useState<TabKey>('command');
  const [rawData, setRawData] = useState<NormalizedLeagueData | null>(null);
  const [rawBundle, setRawBundle] = useState<RawEspnBundle | null>(null);
  const [liveContext, setLiveContext] = useState<LiveMatchupContext | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [warning, setWarning] = useState<string>('');
  const [apiCalls, setApiCalls] = useState<number>(0);
  const [me, setMe] = useState<EspnMembership | null | undefined>(undefined);
  const [fixToday, setFixToday] = useState<boolean>(false);
  const [espnMove, setEspnMove] = useState<StagedRosterSwap | null>(null);
  const [selectMyTeam, setSelectMyTeam] = useState<boolean>(false);
  const [connectOpen, setConnectOpen] = useState<boolean>(false);

  // Interactive What-If, Week Planner, Monte Carlo, Search, Inspector & Compare state
  // Persisted per league in localStorage so mid-week game plans survive reloads!
  const planStorageKey = `courtedge_plan_v1_${prefs.leagueId}_${prefs.selectedTeamId}`;
  const loadSavedPlan = () => {
    try {
      const raw = localStorage.getItem(planStorageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };
  const initialPlan = useMemo(loadSavedPlan, []);

  const [injuryOverrides, setInjuryOverrides] = useState<Record<number, InjuryOverride>>(
    initialPlan.injuryOverrides ?? {}
  );
  const [stagedSwaps, setStagedSwaps] = useState<StagedRosterSwap[]>(
    initialPlan.stagedSwaps ?? []
  );
  const [scheduledMoves, setScheduledMoves] = useState<ScheduledRosterMove[]>(
    initialPlan.scheduledMoves ?? []
  );
  const [dailyLineupOverrides, setDailyLineupOverrides] = useState<
    Record<number, Array<number | null>>
  >(initialPlan.dailyLineupOverrides ?? {});
  const [opponentExtraStreams, setOpponentExtraStreams] = useState<number>(
    initialPlan.opponentExtraStreams ?? 0
  );
  const [useMatchupFactors, setUseMatchupFactors] = useState<boolean>(
    initialPlan.useMatchupFactors !== false
  );
  const [extraWhatIfAddIds, setExtraWhatIfAddIds] = useState<number[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(
        planStorageKey,
        JSON.stringify({
          injuryOverrides,
          stagedSwaps,
          scheduledMoves,
          dailyLineupOverrides,
          opponentExtraStreams,
          useMatchupFactors,
        })
      );
    } catch {
      // ignore
    }
  }, [
    planStorageKey,
    injuryOverrides,
    stagedSwaps,
    scheduledMoves,
    dailyLineupOverrides,
    opponentExtraStreams,
    useMatchupFactors,
  ]);
  const [extraFreeAgents, setExtraFreeAgents] = useState<NormalizedPlayer[]>([]);
  const [searchingEspn, setSearchingEspn] = useState<boolean>(false);
  const [mcTrials, setMcTrials] = useState<number>(2000);
  const [mcVolatility, setMcVolatility] = useState<number>(1.0);
  const [mcSeedOffset, setMcSeedOffset] = useState<number>(0);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<number | null>(null);
  const [comparePlayerIds, setComparePlayerIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState<boolean>(false);
  const [playerNotes, setPlayerNotes] = useState<Record<number, string>>(() => {
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      return raw ? (JSON.parse(raw) as Record<number, string>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(playerNotes));
    } catch {
      // ignore
    }
  }, [playerNotes]);

  const whatIfAddIds = useMemo(
    () => Array.from(new Set([...stagedSwaps.map((s) => s.addPlayerId), ...extraWhatIfAddIds])),
    [stagedSwaps, extraWhatIfAddIds]
  );
  const whatIfDropIds = useMemo(
    () => stagedSwaps.map((s) => s.dropPlayerId),
    [stagedSwaps]
  );

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  const fetchLeague = async (
    leagueId: number,
    seasonId: number,
    demoMode: 'none' | '9cat',
    forceRefresh = false
  ) => {
    setLoading(true);
    setError('');
    setWarning('');
    try {
      const res = await loadLeagueData({
        leagueId,
        seasonId,
        demoMode,
        forceRefresh,
      });
      setRawData(res.data);
      setRawBundle(res.rawBundle);
      if (res.warning) setWarning(res.warning);
      setApiCalls(getSessionApiCalls());
      // Ensure selectedTeamId exists in this league (handles non-contiguous IDs like 1,3,4,5,6,7,8,10!)
      setPrefs((prev) => {
        const exists = res.data.teams.some((t) => t.id === prev.selectedTeamId);
        return {
          ...prev,
          leagueId,
          seasonId,
          demoMode,
          selectedTeamId: exists
            ? prev.selectedTeamId
            : (res.data.teams[0]?.id ?? 1),
        };
      });
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load ESPN league data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeague(prefs.leagueId, prefs.seasonId, prefs.demoMode, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadFromEspn = () => {
    clearLeagueCache();
    return fetchLeague(prefs.leagueId, prefs.seasonId, prefs.demoMode, false);
  };

  // After signing in or out, drop cached (possibly private) data, reload, and select the user's team.
  const handleEspnSessionChange = async () => {
    setMe(undefined);
    await reloadFromEspn();
    setSelectMyTeam(true);
  };

  // Which team the signed-in user owns. undefined until known, null when not signed in or not a member.
  useEffect(() => {
    if (!rawBundle) return;
    let stale = false;
    findMyMembership(rawBundle)
      .catch(() => null)
      .then((found) => {
        if (!stale) setMe(found);
      });
    return () => {
      stale = true;
    };
  }, [rawBundle, selectMyTeam]);

  useEffect(() => {
    if (!selectMyTeam || !me) return;
    setSelectMyTeam(false);
    setPrefs((prev) => ({ ...prev, selectedTeamId: me.teamId }));
  }, [selectMyTeam, me]);

  // Alerts and the widget follow the signed-in user's own team, whichever one is on screen.
  useEffect(() => {
    if (!isNativeApp || !me || !rawData || rawData.source === 'snapshot') return;
    void EspnNative.setTeam({
      leagueId: rawData.leagueId,
      seasonId: rawData.seasonId,
      teamId: me.teamId,
      isPoints: rawData.settings.isPointsLeague,
    }).catch(() => {});
  }, [me, rawData]);

  const openTarget = async (target: OpenTarget) => {
    setSport('nba');
    if (target === 'account') return setConnectOpen(true);
    if (target === 'live') return setActiveTab('live');
    // The app may have been open since yesterday, so load today before suggesting a fix.
    await reloadFromEspn();
    setSelectMyTeam(true);
    setActiveTab('lineup');
    setFixToday(true);
  };

  const onResume = () => {
    const age = rawData ? Date.now() - Date.parse(rawData.capturedAt) : 0;
    if (age > 10 * 60 * 1000 && rawData?.source !== 'snapshot' && !loading) {
      void fetchLeague(prefs.leagueId, prefs.seasonId, prefs.demoMode, false);
    }
  };

  const latest = useRef({ openTarget, onResume });
  latest.current = { openTarget, onResume };
  useEffect(() => {
    // A Home Screen web app also stays open for days, so both versions refresh when reopened.
    const handle = isNativeApp
      ? EspnNative.addListener('openTarget', (e) => void latest.current.openTarget(e.target))
      : null;
    const onVisible = () => {
      if (!document.hidden) latest.current.onResume();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      void handle?.then((h) => h.remove());
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // The live view refreshes itself.
  const pull = usePullToRefresh(
    () => void fetchLeague(prefs.leagueId, prefs.seasonId, prefs.demoMode, true),
    sport === 'nba' && !loading && activeTab !== 'live'
  );

  // Apply valuations reactively when puntStats, extraFreeAgents, or rawData changes
  const data = useMemo(() => {
    if (!rawData) return null;
    const existingFaIds = new Set(rawData.freeAgents.map((p) => p.id));
    const mergedFAs = [
      ...rawData.freeAgents.map((p) => ({ ...p })),
      ...extraFreeAgents
        .filter((p) => !existingFaIds.has(p.id))
        .map((p) => ({ ...p })),
    ];
    const cloned: NormalizedLeagueData = {
      ...rawData,
      teams: rawData.teams.map((t) => ({
        ...t,
        roster: t.roster.map((p) => ({ ...p })),
        pendingMoves: t.pendingMoves && {
          added: t.pendingMoves.added.map((p) => ({ ...p })),
          dropped: t.pendingMoves.dropped,
        },
      })),
      freeAgents: mergedFAs,
    };
    return applyValuations(cloned, prefs.puntStats);
  }, [rawData, extraFreeAgents, prefs.puntStats]);

  // Waivers, trades and playoff tools plan ahead, so they see rosters with pending moves applied.
  const planningData = useMemo(() => data && withPendingMoves(data), [data]);

  const activeTeamId = useMemo(() => {
    if (!data) return prefs.selectedTeamId;
    return data.teams.some((t) => t.id === prefs.selectedTeamId)
      ? prefs.selectedTeamId
      : (data.teams[0]?.id ?? 1);
  }, [data, prefs.selectedTeamId]);

  const pendingMoves = data?.teams.find((t) => t.id === activeTeamId)?.pendingMoves;

  const otherMoves = data?.teams.filter((t) => t.id !== activeTeamId && t.pendingMoves) ?? [];

  const audit = useMemo(
    () => (data ? auditDailyLineup(activeTeamId, data, injuryOverrides) : null),
    [data, activeTeamId, injuryOverrides]
  );

  const baseMatchup = useMemo(
    () =>
      data
        ? simulateMatchup(data, {
            teamId: activeTeamId,
            puntStats: prefs.puntStats,
            injuryOverrides,
            trials: mcTrials,
            volatilityMultiplier: mcVolatility,
            useMatchupFactors,
            liveContext,
            seed: 202700 + data.currentMatchupPeriod * 100 + activeTeamId + mcSeedOffset,
          })
        : null,
    [
      data,
      activeTeamId,
      prefs.puntStats,
      injuryOverrides,
      mcTrials,
      mcVolatility,
      useMatchupFactors,
      liveContext,
      mcSeedOffset,
    ]
  );

  const matchup = useMemo(
    () =>
      data
        ? simulateMatchup(data, {
            teamId: activeTeamId,
            puntStats: prefs.puntStats,
            injuryOverrides,
            whatIfAddPlayerIds: whatIfAddIds,
            whatIfDropPlayerIds: whatIfDropIds,
            scheduledMoves,
            dailyLineupOverrides,
            opponentExtraStreams,
            useMatchupFactors,
            trials: mcTrials,
            volatilityMultiplier: mcVolatility,
            liveContext,
            seed: 202700 + data.currentMatchupPeriod * 100 + activeTeamId + mcSeedOffset,
          })
        : null,
    [
      data,
      activeTeamId,
      prefs.puntStats,
      injuryOverrides,
      whatIfAddIds,
      whatIfDropIds,
      scheduledMoves,
      dailyLineupOverrides,
      opponentExtraStreams,
      useMatchupFactors,
      mcTrials,
      mcVolatility,
      liveContext,
      mcSeedOffset,
    ]
  );

  const playoffReport = useMemo(
    () => (planningData ? buildPlayoffScheduleReport(planningData) : null),
    [planningData]
  );

  const seasonSim = useMemo(() => {
    if (!data || !planningData || !playoffReport) return null;
    const myTeam = planningData.teams.find((t) => t.id === activeTeamId);
    let rosterOverrides: Record<number, NormalizedPlayer[]> | undefined;
    if (myTeam && (whatIfAddIds.length > 0 || whatIfDropIds.length > 0)) {
      const dropSet = new Set(whatIfDropIds);
      const added = data.freeAgents.filter((p) => whatIfAddIds.includes(p.id));
      rosterOverrides = {
        [myTeam.id]: [
          ...myTeam.roster.filter((p) => !dropSet.has(p.id)),
          ...added.map((p) => ({ ...p, onTeamId: myTeam.id, lineupSlotId: 12 })),
        ],
      };
    }
    return simulateSeasonAndPlayoffs(planningData, {
      trials: 1500,
      seed: 202799 + data.leagueId + mcSeedOffset,
      rosterOverrides,
      playoffReport,
    });
  }, [data, planningData, playoffReport, activeTeamId, whatIfAddIds, whatIfDropIds, mcSeedOffset]);

  const streaming = useMemo(
    () =>
      data && matchup
        ? buildStreamingPlan(activeTeamId, data, {
            puntStats: prefs.puntStats,
            battlegroundStatIds: matchup.battlegroundStatIds,
            injuryOverrides,
            hideInjured: prefs.hideInjured ?? true,
          })
        : null,
    [prefs.hideInjured, data, matchup, activeTeamId, prefs.puntStats, injuryOverrides]
  );

  const inspectedPlayer = useMemo(() => {
    if (!data || inspectedPlayerId == null) return null;
    for (const t of [...data.teams, ...(planningData?.teams ?? [])]) {
      const found = t.roster.find((p) => p.id === inspectedPlayerId);
      if (found) return found;
    }
    return data.freeAgents.find((p) => p.id === inspectedPlayerId) ?? null;
  }, [data, inspectedPlayerId]);

  const handleDropWaiverOnRoster = (addPlayerId: number, dropPlayerId: number) => {
    setStagedSwaps((prev) => [
      ...prev.filter((s) => s.dropPlayerId !== dropPlayerId && s.addPlayerId !== addPlayerId),
      { addPlayerId, dropPlayerId },
    ]);
  };

  const handleToggleCompare = (playerId: number) => {
    setComparePlayerIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev.slice(-2), playerId]
    );
  };

  const handleSearchEspnFreeAgents = async (query: string) => {
    if (!data) return;
    setSearchingEspn(true);
    try {
      const found = await searchEspnFreeAgentsByName(data.leagueId, data.seasonId, query);
      if (found.length > 0) {
        setExtraFreeAgents((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...found.filter((p) => !seen.has(p.id))];
        });
      }
      setApiCalls(getSessionApiCalls());
    } catch {
      // ignore search error gracefully
    } finally {
      setSearchingEspn(false);
    }
  };

  const handleTogglePunt = (statId: string) => {
    setPrefs((prev) => ({
      ...prev,
      puntStats: prev.puntStats.includes(statId)
        ? prev.puntStats.filter((s) => s !== statId)
        : [...prev.puntStats, statId],
    }));
  };

  const handleToggleWatchlist = (playerId: number) => {
    setPrefs((prev) => ({
      ...prev,
      watchlistIds: prev.watchlistIds.includes(playerId)
        ? prev.watchlistIds.filter((id) => id !== playerId)
        : [...prev.watchlistIds, playerId],
    }));
  };

  const handleSimulateAdd = (playerId: number) => {
    setExtraWhatIfAddIds((prev) =>
      prev.includes(playerId) ? prev : [...prev, playerId]
    );
    setActiveTab('matchup');
  };

  const handleImportSnapshot = (bundle: RawEspnBundle) => {
    const norm = normalizeEspnBundle(bundle, 'snapshot');
    setRawData(norm);
    setRawBundle(bundle);
    setWarning(`Loaded imported snapshot from ${new Date(bundle.capturedAt).toLocaleString()}.`);
    setPrefs((prev) => ({
      ...prev,
      leagueId: norm.leagueId,
      seasonId: norm.seasonId,
      selectedTeamId: norm.teams[0]?.id ?? prev.selectedTeamId,
    }));
  };

  const espnMoveAdd = data?.freeAgents.find((p) => p.id === espnMove?.addPlayerId);
  const espnMoveDrop = planningData?.teams
    .find((t) => t.id === me?.teamId)
    ?.roster.find((p) => p.id === espnMove?.dropPlayerId);

  const activeTeamName = data?.teams.find((t) => t.id === activeTeamId)?.name;

  useEffect(() => {
    if (sport !== 'nba') return;
    applyAtmosphericTheme(pickAtmosphericPalette('nba', activeTeamName ?? activeTeamId), themeMode);
  }, [sport, activeTeamName, activeTeamId, themeMode]);

  if (sport === 'nfl') {
    return (
      <NflWorkspace
        sportSwitcher={sportSwitcher}
        themeMode={themeMode}
        onToggleTheme={toggleThemeMode}
      />
    );
  }

  return (
    <div className="ce-ambient-shell min-h-screen md:pl-22">
      <NavRail items={NAV_ITEMS} active={activeTab} onSelect={setActiveTab} accent="orange" />
      {pull > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-50 flex justify-center">
          <RefreshCw
            className="h-9 w-9 rounded-full p-2 shadow-md"
            style={{
              backgroundColor: 'var(--ce-surface-solid)',
              color: pull === 1 ? 'var(--ce-accent)' : 'var(--ce-ink-secondary)',
              transform: `rotate(${pull * 270}deg)`,
            }}
          />
        </div>
      )}
      {/* Top Bar */}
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
                  CourtEdge
                </h1>
                {data && (
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{
                      backgroundColor: 'var(--ce-accent-soft)',
                      color: 'var(--ce-accent-ink)',
                    }}
                  >
                    {data.settings.scoringFormat.replace(/_/g, ' ')}
                  </span>
                )}
              </div>
              {data && (
                <div className="text-xs text-[var(--ce-ink-secondary)]">
                  {data.settings.name} · #{data.leagueId} · Wk {data.currentMatchupPeriod}
                </div>
              )}
            </div>
          </div>

          <div className="flex w-full items-center gap-2 md:w-auto md:flex-wrap">
            {/* Team Perspective Switcher */}
            {data && (
              <select
                aria-label="Select your fantasy team"
                value={activeTeamId}
                onChange={(e) => {
                  setPrefs((prev) => ({
                    ...prev,
                    selectedTeamId: Number(e.target.value),
                  }));
                  setStagedSwaps([]);
                  setScheduledMoves([]);
                  setDailyLineupOverrides({});
                  setExtraWhatIfAddIds([]);
                  setLiveContext(null);
                }}
                className="min-h-11 min-w-0 flex-1 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-2xs md:min-h-0 md:flex-none focus:outline-none"
                style={{
                  backgroundColor: 'var(--ce-surface-solid)',
                  color: 'var(--ce-ink)',
                  border: '1px solid var(--ce-border)',
                }}
              >
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.record.wins}-{t.record.losses})
                  </option>
                ))}
              </select>
            )}

            {/* API Call Budget Badge */}
            <div
              className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium shadow-2xs tabular-nums md:flex"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                color: 'var(--ce-ink-secondary)',
                border: '1px solid var(--ce-border)',
              }}
              title="ESPN requests since launch, not counting the Live tab"
            >
              <Activity className="h-3.5 w-3.5" style={{ color: 'var(--ce-accent)' }} />
              <span>API: {apiCalls}</span>
              {data && <span className="uppercase opacity-75">· {data.source}</span>}
            </div>

            <button
              onClick={toggleThemeMode}
              aria-label={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={themeMode === 'dark' ? 'Light mode' : 'Dark mode'}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full p-2 shadow-2xs transition-opacity hover:opacity-80 md:min-h-0 md:min-w-0"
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
                fetchLeague(prefs.leagueId, prefs.seasonId, prefs.demoMode, true)
              }
              disabled={loading}
              aria-label="Refresh"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-2xs disabled:opacity-50 md:min-h-0 md:min-w-0"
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
              onClick={() => setCompareOpen(true)}
              aria-label="Compare players"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-2xs md:min-h-0 md:min-w-0"
              style={{
                backgroundColor: 'var(--ce-surface-solid)',
                color: 'var(--ce-accent-ink)',
                border: '1px solid var(--ce-border)',
              }}
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Compare ({comparePlayerIds.length})</span>
              {comparePlayerIds.length > 0 && <span className="md:hidden">{comparePlayerIds.length}</span>}
            </button>

            <button
              onClick={() => setConnectOpen(true)}
              aria-label="League settings"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-2xs md:min-h-0 md:min-w-0"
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

        {/* Punt Bar (auto-shown for Category / Roto leagues) */}
        {data && !data.settings.isPointsLeague && (
          <div className="border-t border-black/[0.06] bg-white/80">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-1.5 px-5 py-2 text-xs">
              <span className="mr-1 font-semibold uppercase tracking-wider text-[#5B616E]">
                Punt Categories:
              </span>
              {data.settings.scoringCategories.map((c) => {
                const punted = prefs.puntStats.includes(c.statId);
                return (
                  <button
                    key={c.statId}
                    onClick={() => handleTogglePunt(c.statId)}
                    className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
                      punted
                        ? 'bg-[#FDEEEF] text-[#C62839] line-through'
                        : 'bg-[#F6F5F0] text-[#2D3139] hover:bg-[#ECEAE3]'
                    }`}
                  >
                    {c.abbrev}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1600px] px-3 py-4 pb-32 md:px-5 md:py-6 md:pb-10">
        <MobileInstallBanner />
        {warning && (
          <div className="mb-4 rounded-2xl border border-[#A16207]/20 bg-[#FEF7E6] px-4 py-3 text-xs font-medium text-[#854D0E]">
            {warning}
          </div>
        )}

        {pendingMoves && (
          <div className="mb-4 rounded-2xl border border-[#2557A7]/20 bg-[#EEF4FC] px-4 py-3 text-xs text-[#1E3A8A]">
            <strong>Pending moves</strong> (not in today's lineup yet):{' '}
            {[
              ...pendingMoves.added.map((p) => `+ ${p.fullName}`),
              ...pendingMoves.dropped.map((p) => `- ${p.fullName}`),
            ].join(', ')}
            . Future days, waivers and trades already include them.
          </div>
        )}
        {otherMoves.length > 0 && (
          <details className="ce-card mb-4 px-4 py-3 text-xs text-[#2D3139]">
            <summary className="cursor-pointer font-semibold text-[#16181D]">
              Pending moves by other teams ({otherMoves.length}). Win odds already include them.
            </summary>
            {otherMoves.map((t) => (
              <div key={t.id} className="mt-1 text-[#5B616E]">
                <strong className="text-[#16181D]">{t.name}:</strong>{' '}
                {[
                  ...t.pendingMoves!.added.map((p) => `+ ${p.fullName}`),
                  ...t.pendingMoves!.dropped.map((p) => `- ${p.fullName}`),
                ].join(', ')}
              </div>
            ))}
          </details>
        )}

        {error && (
          <div className="mb-4 rounded-2xl border border-[#C62839]/25 bg-[#FDEEEF] px-4 py-3 text-sm text-[#9F1239]">
            <strong>Connection Error:</strong> {error}
          </div>
        )}

        {loading && !data ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-[#5B616E]">
            <RefreshCw className="h-7 w-7 animate-spin text-[#C84B24]" />
            <p className="text-sm font-medium">Loading live ESPN League #{prefs.leagueId}...</p>
          </div>
        ) : data && audit && matchup && baseMatchup && seasonSim && streaming && playoffReport ? (
          <CardDeck
            items={NAV_ITEMS}
            activeKey={activeTab}
            onSelect={setActiveTab}
            accent="orange"
            subtitle={activeTeamName}
          >
            {activeTab === 'command' && (
              <CommandCenterView
                data={data}
                teamId={activeTeamId}
                audit={audit}
                matchup={matchup}
                streaming={streaming}
                playoffReport={playoffReport}
                comparePlayerIds={comparePlayerIds}
                onNavigate={(t) => setActiveTab(t)}
                onSimulateAdd={handleSimulateAdd}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
                onToggleCompare={handleToggleCompare}
              />
            )}
            {activeTab === 'live' && (
              <LiveGameDayView
                key={`${data.leagueId}-${activeTeamId}`}
                data={data}
                teamId={activeTeamId}
                matchup={baseMatchup}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
                onLiveContext={setLiveContext}
              />
            )}
            {activeTab === 'news' && (
              <NewsView
                key={`${data.leagueId}-${activeTeamId}`}
                data={data}
                teamId={activeTeamId}
                watchlistIds={prefs.watchlistIds}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
              />
            )}
            {activeTab === 'lineup' && (
              <LineupEditorView
                key={`${data.leagueId}-${activeTeamId}-${data.currentScoringPeriodId}`}
                data={data}
                me={me}
                fixToday={fixToday}
                onFixTodayHandled={() => setFixToday(false)}
                teamId={activeTeamId}
                injuryOverrides={injuryOverrides}
                onOpenLeague={() => setConnectOpen(true)}
                onSaved={() => void reloadFromEspn()}
              />
            )}
            {activeTab === 'matchup' && (
              <MatchupWarRoomView
                data={data}
                teamId={activeTeamId}
                matchup={matchup}
                seasonSim={seasonSim}
                mcTrials={mcTrials}
                mcVolatility={mcVolatility}
                opponentExtraStreams={opponentExtraStreams}
                useMatchupFactors={useMatchupFactors}
                injuryOverrides={injuryOverrides}
                whatIfAddIds={whatIfAddIds}
                onChangeTrials={setMcTrials}
                onChangeVolatility={setMcVolatility}
                onChangeOpponentStreams={setOpponentExtraStreams}
                onToggleMatchupFactors={() => setUseMatchupFactors((v) => !v)}
                onRerunMonteCarlo={() => setMcSeedOffset((s) => s + 1)}
                onToggleInjuryOverride={(pid, mode) =>
                  setInjuryOverrides((prev) => ({ ...prev, [pid]: mode }))
                }
                onClearWhatIf={() => {
                  setInjuryOverrides({});
                  setStagedSwaps([]);
                  setScheduledMoves([]);
                  setDailyLineupOverrides({});
                  setExtraWhatIfAddIds([]);
                  setLiveContext(null);
                }}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
              />
            )}
            {activeTab === 'planner' && (
              <WeekPlannerView
                data={data}
                teamId={activeTeamId}
                baseMatchup={baseMatchup}
                plannedMatchup={matchup}
                injuryOverrides={injuryOverrides}
                scheduledMoves={scheduledMoves}
                dailyLineupOverrides={dailyLineupOverrides}
                opponentExtraStreams={opponentExtraStreams}
                useMatchupFactors={useMatchupFactors}
                onChangeOpponentStreams={setOpponentExtraStreams}
                onToggleMatchupFactors={() => setUseMatchupFactors((v) => !v)}
                onAddScheduledMove={(effectiveSp, addPlayerId, dropPlayerId) =>
                  setScheduledMoves((prev) => [
                    ...prev,
                    {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      effectiveSp,
                      addPlayerId,
                      dropPlayerId,
                    },
                  ])
                }
                onRemoveScheduledMove={(moveId) =>
                  setScheduledMoves((prev) => prev.filter((m) => m.id !== moveId))
                }
                onSetDayLineupOverride={(sp, slots) =>
                  setDailyLineupOverrides((prev) => ({ ...prev, [sp]: slots }))
                }
                onClearDayLineupOverride={(sp) =>
                  setDailyLineupOverrides((prev) => {
                    const next = { ...prev };
                    delete next[sp];
                    return next;
                  })
                }
                onClearAllPlanning={() => {
                  setScheduledMoves([]);
                  setDailyLineupOverrides({});
                }}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
              />
            )}
            {activeTab === 'streaming' && (
              <StreamingOptimizerView
                data={planningData ?? data}
                teamId={activeTeamId}
                streaming={streaming}
                hideInjured={prefs.hideInjured ?? true}
                onHideInjuredChange={(hideInjured) => setPrefs((prev) => ({ ...prev, hideInjured }))}
                baseMatchup={baseMatchup}
                stagedMatchup={matchup}
                playoffReport={playoffReport}
                swaps={stagedSwaps}
                watchlistIds={prefs.watchlistIds}
                comparePlayerIds={comparePlayerIds}
                searchingEspn={searchingEspn}
                onDropWaiverOnRoster={handleDropWaiverOnRoster}
                onSendSwapToEspn={me?.teamId === activeTeamId ? setEspnMove : undefined}
                onRemoveSwap={(idx) =>
                  setStagedSwaps((prev) => prev.filter((_, i) => i !== idx))
                }
                onResetSwaps={() => setStagedSwaps([])}
                onSearchEspnFreeAgents={handleSearchEspnFreeAgents}
                onToggleWatchlist={handleToggleWatchlist}
                onToggleCompare={handleToggleCompare}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
                onSimulateAdd={handleSimulateAdd}
              />
            )}
            {activeTab === 'trade' && (
              <TradeLabView
                data={planningData ?? data}
                teamId={activeTeamId}
                playoffReport={playoffReport}
                onInspectPlayer={(pid) => setInspectedPlayerId(pid)}
              />
            )}
            {activeTab === 'playoffs' && (
              <PlayoffPlannerView
                data={planningData ?? data}
                teamId={activeTeamId}
                report={playoffReport}
              />
            )}
          </CardDeck>
        ) : null}
      </main>

      {data && playoffReport && (
        <>
          <PlayerInspectorModal
            player={inspectedPlayer}
            data={data}
            playoffReport={playoffReport}
            note={inspectedPlayer ? (playerNotes[inspectedPlayer.id] ?? '') : ''}
            isWatchlisted={
              inspectedPlayer ? prefs.watchlistIds.includes(inspectedPlayer.id) : false
            }
            isCompared={
              inspectedPlayer ? comparePlayerIds.includes(inspectedPlayer.id) : false
            }
            onClose={() => setInspectedPlayerId(null)}
            onSaveNote={(pid, note) =>
              setPlayerNotes((prev) => ({ ...prev, [pid]: note }))
            }
            onToggleWatchlist={handleToggleWatchlist}
            onToggleCompare={handleToggleCompare}
            onStageAdd={handleSimulateAdd}
          />
          <PlayerCompareModal
            open={compareOpen}
            playerIds={comparePlayerIds}
            data={data}
            playoffReport={playoffReport}
            onClose={() => setCompareOpen(false)}
            onAddPlayer={(pid) =>
              setComparePlayerIds((prev) =>
                prev.includes(pid) ? prev : [...prev.slice(-2), pid]
              )
            }
            onRemovePlayer={(pid) =>
              setComparePlayerIds((prev) => prev.filter((id) => id !== pid))
            }
          />
        </>
      )}

      {espnMove && me && data && espnMoveAdd && espnMoveDrop && (
        <AddDropModal
          data={data}
          me={me}
          add={espnMoveAdd}
          drop={espnMoveDrop}
          onClose={(sent) => {
            setEspnMove(null);
            if (!sent) return;
            setStagedSwaps((prev) =>
              prev.filter(
                (x) => x.addPlayerId !== espnMove.addPlayerId || x.dropPlayerId !== espnMove.dropPlayerId
              )
            );
            void reloadFromEspn();
          }}
        />
      )}

      <ConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        currentLeagueId={prefs.leagueId}
        currentSeasonId={prefs.seasonId}
        demoMode={prefs.demoMode}
        data={data}
        rawBundle={rawBundle}
        onConnect={(lid, sid, dm) => fetchLeague(lid, sid, dm, false)}
        onImportSnapshot={handleImportSnapshot}
        onEspnSessionChange={handleEspnSessionChange}
        hasTeam={Boolean(me)}
      />

    </div>
  );
}
