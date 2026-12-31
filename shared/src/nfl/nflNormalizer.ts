import type { NBALiveGame } from '../types';
import compactPlayersRaw from './data/nflPlayersCompact.json';
import {
  ESPN_FFL_DEFAULT_POS_MAP,
  ESPN_FFL_SLOT_MAP,
  ESPN_NFL_PRO_TEAM_MAP,
  NFL_INJURY_PLAY_PROB,
  type NflPosition,
} from './nflConstants';
import type {
  CompactNflPlayerEntry,
  NflDraftPick,
  NflLeagueMode,
  NflMatchup,
  NflNormalizedLeagueData,
  NflNormalizedPlayer,
  NflNormalizedTeam,
  RawSleeperBundle,
} from './nflTypes';

const COMPACT_PLAYERS = compactPlayersRaw as unknown as Record<
  string,
  CompactNflPlayerEntry
>;

function parseNflScoreboard(sbRaw: any): NBALiveGame[] {
  return (sbRaw?.events ?? []).map((ev: any) => {
    const comp = ev.competitions?.[0];
    const home = comp?.competitors?.find((c: any) => c.homeAway === 'home');
    const away = comp?.competitors?.find((c: any) => c.homeAway === 'away');
    const state = ev.status?.type?.state;
    const statusState: 'pre' | 'in' | 'post' =
      state === 'in' || state === 'post' ? state : 'pre';
    const period = Number(ev.status?.period ?? 0);
    const clockMin = Number(ev.status?.clock ?? 0) / 60;
    const fullQuartersLeft = Math.max(0, 4 - period);
    const minutesLeft =
      statusState === 'pre'
        ? 60
        : statusState === 'post'
          ? 0
          : Number(Math.max(0, fullQuartersLeft * 15 + clockMin).toFixed(2));
    const homeNum = Number(home?.score ?? 0);
    const awayNum = Number(away?.score ?? 0);
    return {
      id: String(ev.id ?? ''),
      date: String(ev.date ?? ''),
      shortName: String(ev.shortName ?? ev.name ?? ''),
      statusState,
      statusDetail: String(
        ev.status?.type?.shortDetail ?? ev.status?.type?.description ?? ''
      ),
      homeAbbrev: String(home?.team?.abbreviation ?? ''),
      homeScore: String(home?.score ?? '0'),
      awayAbbrev: String(away?.team?.abbreviation ?? ''),
      awayScore: String(away?.score ?? '0'),
      minutesLeft,
      period,
      scoreDiff: Math.abs(homeNum - awayNum),
    };
  });
}

export function scoreSleeperStatLine(
  stats: Record<string, number> | undefined,
  scoringSettings: Record<string, number>,
  position: NflPosition
): number {
  if (!stats || typeof stats !== 'object') return 0;
  let total = 0;
  for (const [key, weight] of Object.entries(scoringSettings)) {
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight === 0) continue;
    const val = stats[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      total += val * weight;
    } else if (
      key === 'bonus_rec_te' &&
      position === 'TE' &&
      stats.bonus_rec_te === undefined &&
      typeof stats.rec === 'number'
    ) {
      total += stats.rec * weight;
    }
  }
  return Number(Math.max(0, total).toFixed(2));
}

function makePlayerFromCompact(
  id: string,
  opts: {
    ownerRosterId: number;
    isStarter: boolean;
    isIR: boolean;
    isTaxi: boolean;
    trendingAdds: number;
    scoringSettings: Record<string, number>;
    seasonStats?: Record<string, number>;
    weekProjection?: Record<string, number>;
  }
): NflNormalizedPlayer {
  const entry = COMPACT_PLAYERS[id];
  const isTeamDef = !entry && /^[A-Z]{2,3}$/.test(id);
  const position: NflPosition = isTeamDef ? 'DEF' : ((entry?.p ?? 'WR') as NflPosition);
  const injRaw = String(entry?.i ?? 'ACTIVE').toUpperCase();
  const injuryStatus = injRaw === 'NULL' || !injRaw ? 'ACTIVE' : injRaw;
  const playProb = NFL_INJURY_PLAY_PROB[injuryStatus] ?? 1.0;

  const seasonFpts = scoreSleeperStatLine(opts.seasonStats, opts.scoringSettings, position);
  const gamesPlayed = Number(opts.seasonStats?.gp ?? 0);
  const seasonPpg = gamesPlayed > 0 ? Number((seasonFpts / gamesPlayed).toFixed(2)) : 0;
  const rawWeekProj = scoreSleeperStatLine(opts.weekProjection, opts.scoringSettings, position);

  let healthyWeeklyProjPts = 0;
  let weeklyProjPts = 0;
  let projSource: 'sleeper' | 'espn' | 'model' = 'model';

  if (rawWeekProj > 0) {
    healthyWeeklyProjPts = Number(rawWeekProj.toFixed(1));
    weeklyProjPts = Number((rawWeekProj * playProb).toFixed(1));
    projSource = 'sleeper';
  } else if (seasonPpg > 0) {
    healthyWeeklyProjPts = Number(seasonPpg.toFixed(1));
    weeklyProjPts = Number((seasonPpg * playProb).toFixed(1));
    projSource = 'sleeper';
  }

  return {
    id,
    fullName: entry?.n ?? (isTeamDef ? `${id} Defense` : `Player #${id}`),
    position,
    team: entry?.t ?? (isTeamDef ? id : 'FA'),
    age: entry?.a ?? null,
    yearsExp: entry?.e ?? 0,
    injuryStatus,
    playProbability: playProb,
    depthOrder: entry?.d ?? null,
    searchRank: entry?.r ?? 999,
    isStarter: opts.isStarter,
    isIR: opts.isIR,
    isTaxi: opts.isTaxi,
    ownerRosterId: opts.ownerRosterId,
    trendingAdds: opts.trendingAdds,
    healthyWeeklyProjPts,
    weeklyProjPts,
    seasonFpts,
    gamesPlayed,
    seasonPpg,
    trend30Day: 0,
    projSource,
    valueSource: 'model',
    winNowValue: 0,
    dynastyValue: 0,
    ageCurveTier: 'PRIME',
    rankDynasty: 0,
    rankRedraft: 0,
  };
}

export function normalizeSleeperBundle(
  bundle: RawSleeperBundle,
  source: NflNormalizedLeagueData['source'] = 'live'
): NflNormalizedLeagueData {
  const lg = bundle.league ?? {};
  const settings = lg.settings ?? {};
  const scoring = lg.scoring_settings ?? {};
  const scoringSettings: Record<string, number> = {};
  for (const [k, v] of Object.entries(scoring)) {
    if (typeof v === 'number' && Number.isFinite(v)) scoringSettings[k] = v;
  }
  const season = String(lg.season ?? '2026');
  const seasonNum = Number(season) || 2026;
  const currentWeek = Number(bundle.currentWeek ?? settings.leg ?? 15);

  const leagueTypeNum = Number(settings.type ?? 0);
  const mode: NflLeagueMode =
    leagueTypeNum === 2 ? 'DYNASTY' : leagueTypeNum === 1 ? 'KEEPER' : 'REDRAFT';

  const rawSlots: string[] = Array.isArray(lg.roster_positions)
    ? lg.roster_positions
    : ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'];
  const starterSlots = rawSlots.filter((s) => s !== 'BN' && s !== 'IR' && s !== 'TAXI');
  const qbSlotCount = starterSlots.filter((s) => s === 'QB').length;
  const isSuperflex = starterSlots.includes('SUPER_FLEX') || qbSlotCount >= 2;

  const ppr = Number(scoring.rec ?? 1.0);
  const tePremium = Number(scoring.bonus_rec_te ?? 0);
  const passTdPts = Number(scoring.pass_td ?? 4);
  const faabBudget = Number(settings.waiver_budget ?? 100);
  const irSlots = Number(settings.reserve_slots ?? 0);
  const taxiSlots = Number(settings.taxi_slots ?? 0);
  const draftRounds = Number(settings.draft_rounds ?? 4);

  const userById = new Map<string, any>();
  for (const u of Array.isArray(bundle.users) ? bundle.users : []) {
    if (u?.user_id != null) userById.set(String(u.user_id), u);
  }

  const trendingMap = new Map<string, number>();
  for (const t of Array.isArray(bundle.trendingAdd) ? bundle.trendingAdd : []) {
    if (t?.player_id != null) trendingMap.set(String(t.player_id), Number(t.count ?? 0));
  }

  const rosteredIds = new Set<string>();
  const rosterOwnerName = new Map<number, string>();

  const teams: NflNormalizedTeam[] = (Array.isArray(bundle.rosters) ? bundle.rosters : []).map((r: any) => {
    const rosterId = Number(r.roster_id);
    const ownerId = String(r.owner_id ?? '');
    const u = userById.get(ownerId);
    const ownerName = String(u?.display_name ?? `Owner ${rosterId}`);
    const teamName = String(u?.metadata?.team_name || ownerName).trim();
    rosterOwnerName.set(rosterId, teamName);

    const startersArr = Array.isArray(r.starters) ? r.starters.map(String) : [];
    const irArr = Array.isArray(r.reserve) ? r.reserve.map(String) : [];
    const taxiArr = Array.isArray(r.taxi) ? r.taxi.map(String) : [];
    const playersArr = Array.isArray(r.players) ? r.players.map(String) : [];
    const startersSet = new Set<string>(startersArr);
    const irSet = new Set<string>(irArr);
    const taxiSet = new Set<string>(taxiArr);
    const allIds = Array.from(
      new Set<string>([...playersArr, ...taxiArr, ...irArr])
    ).filter((id) => id && id !== '0');

    const players: NflNormalizedPlayer[] = allIds.map((pid) => {
      rosteredIds.add(pid);
      return makePlayerFromCompact(pid, {
        ownerRosterId: rosterId,
        isStarter: startersSet.has(pid),
        isIR: irSet.has(pid),
        isTaxi: taxiSet.has(pid),
        trendingAdds: trendingMap.get(pid) ?? 0,
        scoringSettings,
        seasonStats: bundle.seasonStats?.[pid],
        weekProjection: bundle.weekProjections?.[pid],
      });
    });

    const st = r.settings ?? {};
    const fpts = Number(st.fpts ?? 0) + Number(st.fpts_decimal ?? 0) / 100;
    const ppts = Number(st.ppts ?? 0) + Number(st.ppts_decimal ?? 0) / 100;
    const usedFaab = Number(st.waiver_budget_used ?? 0);

    return {
      rosterId,
      ownerId,
      teamName,
      ownerName,
      wins: Number(st.wins ?? 0),
      losses: Number(st.losses ?? 0),
      ties: Number(st.ties ?? 0),
      fpts: Number(fpts.toFixed(2)),
      ppts: Number(ppts.toFixed(2)),
      faabRemaining: Math.max(0, faabBudget - usedFaab),
      players,
      picks: [],
    };
  });

  // Reconstruct 3-year rookie draft pick ownership for Dynasty / Keeper leagues
  if (mode === 'DYNASTY' || mode === 'KEEPER') {
    const pickMap = new Map<string, NflDraftPick>();
    const pickSeasons = [seasonNum + 1, seasonNum + 2, seasonNum + 3];
    for (const yr of pickSeasons) {
      for (let round = 1; round <= draftRounds; round++) {
        for (const t of teams) {
          const key = `${yr}-R${round}-orig${t.rosterId}`;
          pickMap.set(key, {
            id: key,
            season: yr,
            round,
            originalRosterId: t.rosterId,
            ownerRosterId: t.rosterId,
            originalOwnerName: t.teamName,
            tier: 'MID',
            dynastyValue: 0,
            label: `${yr} Rd ${round} (${t.teamName})`,
          });
        }
      }
    }

    for (const tp of bundle.tradedPicks ?? []) {
      const yr = Number(tp.season);
      const round = Number(tp.round);
      const origId = Number(tp.roster_id);
      const ownerId = Number(tp.owner_id);
      const key = `${yr}-R${round}-orig${origId}`;
      const existing = pickMap.get(key);
      if (existing) {
        existing.ownerRosterId = ownerId;
      }
    }

    for (const pick of pickMap.values()) {
      const ownerTeam = teams.find((t) => t.rosterId === pick.ownerRosterId);
      if (ownerTeam) ownerTeam.picks.push(pick);
    }
    for (const t of teams) {
      t.picks.sort((a, b) => a.season - b.season || a.round - b.round);
    }
  }

  // Group matchups by matchup_id
  const matchupGroups = new Map<number, NflMatchup>();
  for (const m of bundle.matchups ?? []) {
    const mid = Number(m.matchup_id ?? 0);
    if (!mid) continue;
    if (!matchupGroups.has(mid)) {
      matchupGroups.set(mid, { matchupId: mid, week: currentWeek, sides: [] });
    }
    matchupGroups.get(mid)!.sides.push({
      rosterId: Number(m.roster_id),
      points: Number(m.points ?? 0),
      starters: (m.starters ?? []).map(String),
    });
  }

  // Build league-specific free agents from compact directory
  const freeAgents: NflNormalizedPlayer[] = [];
  for (const pid of Object.keys(COMPACT_PLAYERS)) {
    if (rosteredIds.has(pid)) continue;
    freeAgents.push(
      makePlayerFromCompact(pid, {
        ownerRosterId: 0,
        isStarter: false,
        isIR: false,
        isTaxi: false,
        trendingAdds: trendingMap.get(pid) ?? 0,
        scoringSettings,
        seasonStats: bundle.seasonStats?.[pid],
        weekProjection: bundle.weekProjections?.[pid],
      })
    );
  }

  // Parse recent Sleeper transactions (trades + waivers + FAs)
  const transactions = (Array.isArray(bundle.transactions) ? bundle.transactions : [])
    .filter((tx: any) => tx && tx.status === 'complete')
    .sort((a: any, b: any) => Number(b.created ?? 0) - Number(a.created ?? 0))
    .slice(0, 20)
    .map((tx: any) => {
      const rIds: number[] = Array.isArray(tx.roster_ids) ? tx.roster_ids.map(Number) : [];
      const teamNames = rIds.map((rid) => rosterOwnerName.get(rid) ?? `Team ${rid}`);
      const addsObj: Record<string, number> =
        tx.adds && typeof tx.adds === 'object' ? tx.adds : {};
      const dropsObj: Record<string, number> =
        tx.drops && typeof tx.drops === 'object' ? tx.drops : {};
      const addedNames = Object.keys(addsObj).map(
        (pid) => COMPACT_PLAYERS[pid]?.n ?? `Player #${pid}`
      );
      const droppedNames = Object.keys(dropsObj).map(
        (pid) => COMPACT_PLAYERS[pid]?.n ?? `Player #${pid}`
      );
      const txType: 'trade' | 'waiver' | 'free_agent' =
        tx.type === 'trade' ? 'trade' : tx.type === 'waiver' ? 'waiver' : 'free_agent';

      let tradeSides:
        | Array<{
            rosterId: number;
            teamName: string;
            receivedPlayers: string[];
            receivedPicks: string[];
            totalDynastyValue: number;
          }>
        | undefined;

      if (txType === 'trade') {
        tradeSides = rIds.map((rid) => {
          const recPlayers = Object.entries(addsObj)
            .filter(([, toRid]) => Number(toRid) === rid)
            .map(([pid]) => COMPACT_PLAYERS[pid]?.n ?? `Player #${pid}`);
          const recPicks = (tx.draft_picks ?? [])
            .filter((pk: any) => Number(pk.owner_id) === rid)
            .map((pk: any) => `${pk.season} Rd ${pk.round}`);
          return {
            rosterId: rid,
            teamName: rosterOwnerName.get(rid) ?? `Team ${rid}`,
            receivedPlayers: recPlayers,
            receivedPicks: recPicks,
            totalDynastyValue: 0,
          };
        });
      }

      return {
        id: String(tx.transaction_id ?? Math.random()),
        week: Number(tx.leg ?? currentWeek),
        type: txType,
        createdAt: Number(tx.created ?? 0),
        teamNames,
        addedNames,
        droppedNames,
        tradeSides,
      };
    });

  const hasSleeperExact =
    teams.some((t) => t.players.some((p) => p.projSource === 'sleeper')) ||
    freeAgents.some((p) => p.projSource === 'sleeper');

  return {
    platform: 'sleeper',
    leagueId: String(lg.league_id ?? bundle.leagueId),
    previousLeagueId: lg.previous_league_id ? String(lg.previous_league_id) : undefined,
    season,
    currentWeek,
    name: String(lg.name ?? `Sleeper League ${bundle.leagueId}`),
    mode,
    isSuperflex,
    tePremium,
    ppr,
    passTdPts,
    faabBudget,
    irSlots,
    taxiSlots,
    draftRounds,
    starterSlots,
    scoringSettings,
    fantasyCalc: bundle.fantasyCalc ?? null,
    valuationSource: bundle.fantasyCalc ? 'fantasycalc' : 'model',
    scoringSource: hasSleeperExact ? 'sleeper-exact' : 'model',
    teams,
    freeAgents,
    matchups: Array.from(matchupGroups.values()),
    scoreboard: parseNflScoreboard(bundle.scoreboard),
    transactions,
    source,
    capturedAt: bundle.capturedAt ?? new Date().toISOString(),
  };
}

export function normalizeEspnFootballBundle(
  raw: {
    capturedAt: string;
    leagueId: number;
    seasonId: number;
    league: any;
    freeAgents: any;
    scoreboard: any;
    fantasyCalc?: any;
  },
  source: NflNormalizedLeagueData['source'] = 'live'
): NflNormalizedLeagueData {
  const lg = raw.league ?? {};
  const settings = lg.settings ?? {};
  const currentWeek = Number(lg.scoringPeriodId ?? lg.status?.currentMatchupPeriod ?? 1);
  const slotCounts: Record<string, number> =
    settings.rosterSettings?.lineupSlotCounts ?? {};

  const starterSlots: string[] = [];
  for (const [slotIdStr, count] of Object.entries(slotCounts)) {
    const label = ESPN_FFL_SLOT_MAP[Number(slotIdStr)];
    if (!label || label === 'BN' || label === 'IR') continue;
    for (let i = 0; i < Number(count); i++) starterSlots.push(label);
  }
  const irSlots = Number(slotCounts['21'] ?? 0);
  const isSuperflex =
    starterSlots.includes('SUPER_FLEX') ||
    starterSlots.filter((s) => s === 'QB').length >= 2;

  const scoringItems: any[] = settings.scoringSettings?.scoringItems ?? [];
  const pprItem = scoringItems.find((s) => Number(s.statId) === 53);
  const passTdItem = scoringItems.find((s) => Number(s.statId) === 4);
  const ppr = pprItem ? Number(pprItem.points ?? 1) : 1.0;
  const passTdPts = passTdItem ? Number(passTdItem.points ?? 4) : 4;
  const faabBudget = Number(settings.acquisitionSettings?.acquisitionBudget ?? 100);

  const mapEspnPlayer = (p: any, rosterId: number, slotId: number): NflNormalizedPlayer => {
    const pos = ESPN_FFL_DEFAULT_POS_MAP[Number(p?.defaultPositionId ?? 3)] ?? 'WR';
    const inj = String(p?.injuryStatus ?? 'ACTIVE').toUpperCase();
    const playProb = NFL_INJURY_PLAY_PROB[inj] ?? 1.0;
    const pctOwned = Number(p?.ownership?.percentOwned ?? 0);
    const statsArr: any[] = Array.isArray(p?.stats) ? p.stats : [];
    const projEntry = statsArr.find(
      (s) => Number(s.statSourceId) === 1 && Number(s.scoringPeriodId) === currentWeek
    ) ?? statsArr.find((s) => Number(s.statSourceId) === 1 && Number(s.statSplitTypeId) === 0);
    const actualEntry = statsArr.find(
      (s) => Number(s.statSourceId) === 0 && Number(s.statSplitTypeId) === 0
    );
    const seasonFpts = Number(actualEntry?.appliedTotal ?? 0);
    const seasonPpg = Number(actualEntry?.appliedAverage ?? 0);
    const gamesPlayed = seasonPpg > 0 ? Math.round(seasonFpts / seasonPpg) : 0;
    const rawProj = Number(projEntry?.appliedAverage ?? projEntry?.appliedTotal ?? 0);
    const healthyWeeklyProjPts =
      rawProj > 0 ? Number(rawProj.toFixed(1)) : seasonPpg > 0 ? Number(seasonPpg.toFixed(1)) : 0;
    const projSource: 'espn' | 'model' = healthyWeeklyProjPts > 0 ? 'espn' : 'model';

    return {
      id: `espn-${p?.id ?? 0}`,
      fullName: String(p?.fullName ?? 'Unknown Player'),
      position: pos,
      team: ESPN_NFL_PRO_TEAM_MAP[Number(p?.proTeamId ?? 0)] ?? 'FA',
      age: null,
      yearsExp: 2,
      injuryStatus: inj,
      playProbability: playProb,
      depthOrder: pctOwned > 50 ? 1 : 2,
      searchRank: Math.max(1, Math.round(350 - pctOwned * 3.2)),
      isStarter: slotId !== 20 && slotId !== 21 && slotId >= 0,
      isIR: slotId === 21,
      isTaxi: false,
      ownerRosterId: rosterId,
      trendingAdds: 0,
      healthyWeeklyProjPts,
      weeklyProjPts: Number((healthyWeeklyProjPts * playProb).toFixed(1)),
      seasonFpts: Number(seasonFpts.toFixed(2)),
      gamesPlayed,
      seasonPpg: Number(seasonPpg.toFixed(2)),
      trend30Day: 0,
      projSource,
      valueSource: 'model',
      winNowValue: 0,
      dynastyValue: 0,
      ageCurveTier: 'PRIME',
      rankDynasty: 0,
      rankRedraft: 0,
    };
  };

  const teams: NflNormalizedTeam[] = (lg.teams ?? []).map((t: any) => {
    const rosterId = Number(t.id);
    const overall = t.record?.overall ?? {};
    const players: NflNormalizedPlayer[] = (t.roster?.entries ?? []).map((e: any) =>
      mapEspnPlayer(e.playerPoolEntry?.player, rosterId, Number(e.lineupSlotId ?? 20))
    );
    const usedBudget = Number(t.transactionCounter?.acquisitionBudgetSpent ?? 0);
    return {
      rosterId,
      ownerId: String(rosterId),
      teamName: String(t.name ?? `Team ${rosterId}`).trim(),
      ownerName: String(t.abbrev ?? `T${rosterId}`).trim(),
      wins: Number(overall.wins ?? 0),
      losses: Number(overall.losses ?? 0),
      ties: Number(overall.ties ?? 0),
      fpts: Number(overall.pointsFor ?? 0),
      ppts: Number(overall.pointsFor ?? 0),
      faabRemaining: Math.max(0, faabBudget - usedBudget),
      players,
      picks: [],
    };
  });

  const freeAgents: NflNormalizedPlayer[] = (raw.freeAgents?.players ?? [])
    .filter((x: any) => x?.player)
    .map((x: any) => mapEspnPlayer(x.player, 0, -1));

  const matchups: NflMatchup[] = (lg.schedule ?? [])
    .filter((m: any) => Number(m.matchupPeriodId) === currentWeek)
    .map((m: any) => ({
      matchupId: Number(m.id ?? 0),
      week: currentWeek,
      sides: [
        ...(m.home?.teamId
          ? [{ rosterId: Number(m.home.teamId), points: Number(m.home.totalPointsLive ?? m.home.totalPoints ?? 0), starters: [] }]
          : []),
        ...(m.away?.teamId
          ? [{ rosterId: Number(m.away.teamId), points: Number(m.away.totalPointsLive ?? m.away.totalPoints ?? 0), starters: [] }]
          : []),
      ],
    }));

  const hasEspnExact =
    teams.some((t) => t.players.some((p) => p.projSource === 'espn')) ||
    freeAgents.some((p) => p.projSource === 'espn');

  return {
    platform: 'espn',
    leagueId: String(raw.leagueId),
    season: String(raw.seasonId),
    currentWeek,
    name: String(settings.name ?? `ESPN Football #${raw.leagueId}`),
    mode: 'REDRAFT',
    isSuperflex,
    tePremium: 0,
    ppr,
    passTdPts,
    faabBudget,
    irSlots,
    taxiSlots: 0,
    draftRounds: 0,
    starterSlots,
    scoringSettings: { rec: ppr, pass_td: passTdPts },
    fantasyCalc: raw.fantasyCalc ?? null,
    valuationSource: raw.fantasyCalc ? 'fantasycalc' : 'model',
    scoringSource: hasEspnExact ? 'espn-exact' : 'model',
    teams,
    freeAgents,
    matchups,
    scoreboard: parseNflScoreboard(raw.scoreboard),
    transactions: [],
    source,
    capturedAt: raw.capturedAt,
  };
}

export function convertNflToRedraftDemo(
  data: NflNormalizedLeagueData
): NflNormalizedLeagueData {
  return {
    ...data,
    name: `${data.name} (Redraft Preview)`,
    mode: 'REDRAFT',
    source: 'demo-redraft',
    teams: data.teams.map((t) => ({ ...t, picks: [] })),
  };
}
