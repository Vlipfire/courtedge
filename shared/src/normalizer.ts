import {
  ACTIVE_SLOT_IDS,
  BENCH_SLOT_ID,
  DEFAULT_POSITION_MAP,
  INJURY_PLAY_PROBABILITY,
  IR_SLOT_ID,
  NINE_CAT_DEFAULT_IDS,
  PERCENTAGE_STAT_COMPONENTS,
  PRO_TEAM_MAP,
  STATS_MAP,
} from './constants';
import type {
  MatchupTeamSide,
  NBALiveGame,
  NormalizedLeagueData,
  NormalizedMatchup,
  NormalizedPlayer,
  NormalizedSettings,
  NormalizedTeam,
  PlayerStatSplits,
  ProGame,
  RawEspnBundle,
  ScoringCategoryConfig,
  ScoringFormat,
  StatLine,
} from './types';

function extractPerGameStats(statEntry: any): { line: StatLine; gp: number } {
  if (!statEntry) return { line: {}, gp: 0 };
  const rawStats: Record<string, number> = statEntry.stats ?? {};
  const avgStats: Record<string, number> | undefined = statEntry.averageStats;
  const gp = Number(rawStats['42'] ?? 0);

  if (avgStats && Object.keys(avgStats).length > 0) {
    const out: StatLine = {};
    for (const [k, v] of Object.entries(avgStats)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return { line: out, gp: gp > 0 ? gp : 1 };
  }

  const out: StatLine = {};
  const divisor = gp > 0 ? gp : 1;
  for (const [k, v] of Object.entries(rawStats)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    // Percentage / rate stats are already per-game or ratios
    if (
      k === '19' ||
      k === '20' ||
      k === '21' ||
      k === '22' ||
      k === '35' ||
      k === '44' ||
      (Number(k) >= 26 && Number(k) <= 34)
    ) {
      out[k] = v;
    } else {
      out[k] = v / divisor;
    }
  }
  return { line: out, gp };
}

function buildBlendedStats(splits: Omit<PlayerStatSplits, 'blended'>): StatLine {
  const sources: Array<{ line: StatLine; weight: number }> = [];
  if (splits.seasonGP >= 3 && Object.keys(splits.season).length > 0) {
    sources.push({ line: splits.season, weight: 0.5 });
  }
  if (splits.last15GP >= 2 && Object.keys(splits.last15).length > 0) {
    sources.push({ line: splits.last15, weight: 0.3 });
  }
  if (splits.last7GP >= 1 && Object.keys(splits.last7).length > 0) {
    sources.push({ line: splits.last7, weight: 0.2 });
  }
  if (sources.length === 0 && Object.keys(splits.projected).length > 0) {
    return { ...splits.projected };
  }
  if (sources.length === 0) {
    return { ...splits.season };
  }

  const totalW = sources.reduce((acc, s) => acc + s.weight, 0);
  const keys = new Set<string>();
  for (const s of sources) {
    for (const k of Object.keys(s.line)) keys.add(k);
  }

  const blended: StatLine = {};
  for (const k of keys) {
    let val = 0;
    for (const s of sources) {
      val += (s.line[k] ?? 0) * (s.weight / totalW);
    }
    blended[k] = val;
  }

  // Recompute percentage stats from blended makes/attempts for accuracy
  for (const [pctId, comp] of Object.entries(PERCENTAGE_STAT_COMPONENTS)) {
    const att = blended[comp.att] ?? 0;
    const made = blended[comp.made] ?? 0;
    if (att > 0) {
      blended[pctId] = made / att;
    }
  }

  return blended;
}

export function normalizeSingleEspnPlayer(
  rawPlayer: any,
  seasonId: number,
  opts: { lineupSlotId: number; onTeamId: number; status: string }
): NormalizedPlayer {
  return normalizePlayer(rawPlayer, seasonId, opts);
}

function normalizePlayer(
  rawPlayer: any,
  seasonId: number,
  opts: { lineupSlotId: number; onTeamId: number; status: string }
): NormalizedPlayer {
  const statsArr: any[] = rawPlayer?.stats ?? [];
  const findSplit = (prefix: string) =>
    statsArr.find((s) => s.id === `${prefix}${seasonId}`);

  const seasonRes = extractPerGameStats(findSplit('00'));
  const last7Res = extractPerGameStats(findSplit('01'));
  const last15Res = extractPerGameStats(findSplit('02'));
  const last30Res = extractPerGameStats(findSplit('03'));
  const projRes = extractPerGameStats(findSplit('10'));

  const baseSplits = {
    season: seasonRes.line,
    seasonGP: seasonRes.gp,
    last7: last7Res.line,
    last7GP: last7Res.gp,
    last15: last15Res.line,
    last15GP: last15Res.gp,
    last30: last30Res.line,
    last30GP: last30Res.gp,
    projected: projRes.line,
  };

  const blended = buildBlendedStats(baseSplits);
  const injuryStatus = String(rawPlayer?.injuryStatus ?? 'ACTIVE').toUpperCase();
  const proTeamId = Number(rawPlayer?.proTeamId ?? 0);
  const defaultPositionId = Number(rawPlayer?.defaultPositionId ?? 1);

  return {
    id: Number(rawPlayer?.id ?? 0),
    fullName: String(rawPlayer?.fullName ?? 'Unknown Player'),
    proTeamId,
    proTeamAbbrev: PRO_TEAM_MAP[proTeamId] ?? 'FA',
    defaultPositionId,
    position: DEFAULT_POSITION_MAP[defaultPositionId] ?? 'UT',
    eligibleSlots: Array.isArray(rawPlayer?.eligibleSlots)
      ? rawPlayer.eligibleSlots.map(Number)
      : [11],
    lineupSlotId: opts.lineupSlotId,
    injuryStatus,
    injured: Boolean(rawPlayer?.injured) || injuryStatus === 'OUT' || injuryStatus === 'SUSPENSION',
    playProbability: INJURY_PLAY_PROBABILITY[injuryStatus] ?? 1.0,
    percentOwned: Number(rawPlayer?.ownership?.percentOwned ?? 0),
    percentChange: Number(rawPlayer?.ownership?.percentChange ?? 0),
    onTeamId: opts.onTeamId,
    status: opts.status,
    splits: { ...baseSplits, blended },
    blendedFPG: 0,
    seasonFPG: 0,
    last7FPG: 0,
    last15FPG: 0,
    projectedFPG: 0,
    leagueScoringEdge: 0,
    trendDelta: 0,
    zScoreTotal: 0,
    zScoresByStat: {},
    vorp: 0,
    rank: 0,
    volatilityPct: 0.32,
    consistencyTier: 'BALANCED',
  };
}

function buildMatchupPeriodScoringMap(
  schedule: any[],
  currentMatchupPeriod: number,
  currentScoringPeriodId: number,
  regSeasonMatchupCount: number,
  playoffTeamCount: number,
  playoffMatchupPeriodLength: number
): { matchupPeriods: Record<number, number[]>; playoffMatchupPeriods: number[] } {
  // Determine anchor scoring period start for current matchup period from actual schedule data
  let anchorWeek = currentMatchupPeriod;
  let anchorStartSp = currentScoringPeriodId;

  const knownWeekStarts: Array<{ week: number; minSp: number; len: number }> = [];
  for (const m of schedule ?? []) {
    const mp = Number(m.matchupPeriodId ?? 0);
    if (!mp) continue;
    const keys = Object.keys(m.home?.pointsByScoringPeriod ?? {})
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    if (keys.length > 0) {
      knownWeekStarts.push({ week: mp, minSp: keys[0], len: keys.length });
    }
  }

  const currentKnown = knownWeekStarts.find((k) => k.week === currentMatchupPeriod);
  if (currentKnown) {
    anchorWeek = currentKnown.week;
    anchorStartSp = currentKnown.minSp;
  } else if (knownWeekStarts.length > 0) {
    const lastKnown = knownWeekStarts.sort((a, b) => b.week - a.week)[0];
    anchorWeek = lastKnown.week;
    anchorStartSp = lastKnown.minSp;
  }

  const playoffRounds =
    playoffTeamCount >= 5 ? 3 : playoffTeamCount >= 3 ? 2 : playoffTeamCount >= 2 ? 1 : 0;
  const totalMatchups = regSeasonMatchupCount + playoffRounds;
  const matchupPeriods: Record<number, number[]> = {};
  const playoffMatchupPeriods: number[] = [];

  for (let w = 1; w <= totalMatchups; w++) {
    const isPlayoff = w > regSeasonMatchupCount;
    if (isPlayoff) playoffMatchupPeriods.push(w);
    const weekLen = isPlayoff ? Math.max(1, playoffMatchupPeriodLength) * 7 : 7;
    const startSp =
      w <= regSeasonMatchupCount
        ? anchorStartSp + (w - anchorWeek) * 7
        : anchorStartSp +
          (regSeasonMatchupCount - anchorWeek + 1) * 7 +
          (w - regSeasonMatchupCount - 1) * weekLen;
    const sps: number[] = [];
    for (let d = 0; d < weekLen; d++) {
      if (startSp + d > 0) sps.push(startSp + d);
    }
    matchupPeriods[w] = sps;
  }

  return { matchupPeriods, playoffMatchupPeriods };
}

function normalizeMatchupSide(side: any): MatchupTeamSide | undefined {
  if (!side || side.teamId == null) return undefined;
  const cumulativeStats: Record<string, { value: number; result?: string }> = {};
  const scoreByStat = side.cumulativeScore?.scoreByStat ?? {};
  for (const [statId, obj] of Object.entries<any>(scoreByStat)) {
    cumulativeStats[statId] = {
      value: Number(obj?.score ?? 0),
      result: obj?.result ?? undefined,
    };
  }
  const pointsByScoringPeriod: Record<number, number> = {};
  for (const [sp, pts] of Object.entries<any>(side.pointsByScoringPeriod ?? {})) {
    pointsByScoringPeriod[Number(sp)] = Number(pts ?? 0);
  }
  return {
    teamId: Number(side.teamId),
    totalPoints: Number(side.totalPoints ?? 0),
    totalPointsLive: Number(side.totalPointsLive ?? side.totalPoints ?? 0),
    totalProjectedPointsLive: Number(side.totalProjectedPointsLive ?? 0),
    pointsByScoringPeriod,
    cumulativeStats,
    wins: Number(side.cumulativeScore?.wins ?? 0),
    losses: Number(side.cumulativeScore?.losses ?? 0),
    ties: Number(side.cumulativeScore?.ties ?? 0),
  };
}

export function normalizeScoreboard(
  raw: any,
  regulationMinutes = 48,
  quarterMinutes = 12
): NBALiveGame[] {
  return (raw?.events ?? []).map((ev: any) => {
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
        ? regulationMinutes
        : statusState === 'post'
          ? 0
          : Number(Math.max(0, fullQuartersLeft * quarterMinutes + clockMin).toFixed(2));
    const homeNum = Number(home?.score ?? 0);
    const awayNum = Number(away?.score ?? 0);
    return {
      id: String(ev.id ?? ''),
      date: String(ev.date ?? ''),
      shortName: String(ev.shortName ?? ev.name ?? ''),
      statusState,
      statusDetail: String(ev.status?.type?.shortDetail ?? ev.status?.type?.description ?? ''),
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

export function normalizeEspnBundle(
  bundle: RawEspnBundle,
  source: NormalizedLeagueData['source'] = 'live'
): NormalizedLeagueData {
  const rawLeague = bundle.league ?? {};
  const rawSettings = rawLeague.settings ?? {};
  const seasonId = Number(rawLeague.seasonId ?? bundle.seasonId ?? 2027);
  const currentMatchupPeriod = Number(
    rawLeague.status?.currentMatchupPeriod ?? 1
  );
  const currentScoringPeriodId = Number(
    rawLeague.scoringPeriodId ??
      bundle.proSchedule?.currentScoringPeriod?.id ??
      1
  );

  // Scoring format & categories
  const rawScoringType = String(
    rawSettings.scoringSettings?.scoringType ?? 'H2H_POINTS'
  ).toUpperCase();
  const scoringFormat: ScoringFormat =
    rawScoringType === 'H2H_CATEGORY' ||
    rawScoringType === 'H2H_MOST_CATEGORIES' ||
    rawScoringType === 'ROTO'
      ? (rawScoringType as ScoringFormat)
      : 'H2H_POINTS';
  const isPointsLeague = scoringFormat === 'H2H_POINTS';

  const rawScoringItems: any[] = rawSettings.scoringSettings?.scoringItems ?? [];
  const scoringCategories: ScoringCategoryConfig[] = rawScoringItems.map((item) => {
    const statId = String(item.statId);
    return {
      statId,
      abbrev: STATS_MAP[statId] ?? statId,
      points: Number(item.points ?? 0),
      isReverseItem: Boolean(item.isReverseItem) || statId === '11',
      isPercentage: Boolean(PERCENTAGE_STAT_COMPONENTS[statId]),
    };
  });

  const scoringWeights: Record<string, number> = {};
  for (const cat of scoringCategories) {
    scoringWeights[cat.statId] = cat.points;
  }

  // Roster slots
  const rawSlotCounts: Record<string, number> =
    rawSettings.rosterSettings?.lineupSlotCounts ?? {};
  const lineupSlotCounts: Record<number, number> = {};
  const activeSlots: number[] = [];
  for (const slotId of ACTIVE_SLOT_IDS) {
    const count = Number(rawSlotCounts[String(slotId)] ?? 0);
    lineupSlotCounts[slotId] = count;
    for (let i = 0; i < count; i++) activeSlots.push(slotId);
  }
  const benchSlotCount = Number(rawSlotCounts[String(BENCH_SLOT_ID)] ?? 5);
  const irSlotCount = Number(rawSlotCounts[String(IR_SLOT_ID)] ?? 0);
  lineupSlotCounts[BENCH_SLOT_ID] = benchSlotCount;
  lineupSlotCounts[IR_SLOT_ID] = irSlotCount;

  // Schedule & playoff weeks
  const regSeasonMatchupCount = Number(
    rawSettings.scheduleSettings?.matchupPeriodCount ?? 21
  );
  const playoffTeamCount = Number(
    rawSettings.scheduleSettings?.playoffTeamCount ?? 6
  );
  const playoffMatchupPeriodLength = Number(
    rawSettings.scheduleSettings?.playoffMatchupPeriodLength ?? 1
  );

  const { matchupPeriods, playoffMatchupPeriods } = buildMatchupPeriodScoringMap(
    rawLeague.schedule ?? [],
    currentMatchupPeriod,
    currentScoringPeriodId,
    regSeasonMatchupCount,
    playoffTeamCount,
    playoffMatchupPeriodLength
  );

  // Acquisition settings
  const acq = rawSettings.acquisitionSettings ?? {};
  const matchupAcquisitionLimit = Number(acq.matchupAcquisitionLimit ?? -1);
  const matchupLimitPerScoringPeriod = Boolean(acq.matchupLimitPerScoringPeriod);
  const weekLen = matchupPeriods[currentMatchupPeriod]?.length ?? 7;
  const effectiveWeeklyAcqLimit =
    matchupAcquisitionLimit < 0
      ? -1
      : matchupLimitPerScoringPeriod
        ? matchupAcquisitionLimit * weekLen
        : matchupAcquisitionLimit;

  const settings: NormalizedSettings = {
    name: String(rawSettings.name ?? `ESPN League ${bundle.leagueId}`),
    size: Number(rawSettings.size ?? rawLeague.teams?.length ?? 8),
    scoringFormat,
    isPointsLeague,
    scoringCategories,
    scoringWeights,
    lineupSlotCounts,
    activeSlots,
    benchSlotCount,
    irSlotCount,
    matchupAcquisitionLimit,
    matchupLimitPerScoringPeriod,
    seasonAcquisitionLimit: Number(acq.acquisitionLimit ?? -1),
    faab: Boolean(acq.isUsingAcquisitionBudget),
    regSeasonMatchupCount,
    playoffTeamCount,
    playoffMatchupPeriodLength,
    matchupPeriods,
    playoffMatchupPeriods,
    tradeDeadlineMs: rawSettings.tradeSettings?.deadlineDate
      ? Number(rawSettings.tradeSettings.deadlineDate)
      : undefined,
  };

  // Teams & rosters
  const teams: NormalizedTeam[] = (rawLeague.teams ?? []).map((t: any) => {
    const teamId = Number(t.id);
    const overall = t.record?.overall ?? {};
    const usedThisWeek = Number(
      t.transactionCounter?.matchupAcquisitionTotals?.[String(currentMatchupPeriod)] ?? 0
    );
    const usedSeason = Number(t.transactionCounter?.acquisitions ?? 0);
    const remainingThisWeek =
      effectiveWeeklyAcqLimit < 0
        ? -1
        : Math.max(0, effectiveWeeklyAcqLimit - usedThisWeek);

    const roster: NormalizedPlayer[] = (t.roster?.entries ?? []).map((e: any) =>
      normalizePlayer(e.playerPoolEntry?.player, seasonId, {
        lineupSlotId: Number(e.lineupSlotId ?? BENCH_SLOT_ID),
        onTeamId: teamId,
        status: 'ONTEAM',
      })
    );

    return {
      id: teamId,
      abbrev: String(t.abbrev ?? `T${teamId}`).trim(),
      name: String(t.name ?? `Team ${teamId}`).trim(),
      logo: t.logo,
      playoffSeed: Number(t.playoffSeed ?? 0),
      standing: Number(t.rankCalculatedFinal || t.playoffSeed || 0),
      record: {
        wins: Number(overall.wins ?? 0),
        losses: Number(overall.losses ?? 0),
        ties: Number(overall.ties ?? 0),
        pointsFor: Number(overall.pointsFor ?? t.points ?? 0),
        pointsAgainst: Number(overall.pointsAgainst ?? 0),
        percentage: Number(overall.percentage ?? 0),
      },
      acquisitionsUsedThisWeek: usedThisWeek,
      acquisitionsUsedSeason: usedSeason,
      remainingAcquisitionsThisWeek: remainingThisWeek,
      roster,
    };
  });

  // Moves that take effect next scoring period
  const incoming = new Set<number>();
  for (const raw of bundle.upcomingRosters?.teams ?? []) {
    const team = teams.find((t) => t.id === Number(raw.id));
    const entries: any[] = raw.roster?.entries ?? [];
    if (!team || entries.length === 0) continue;
    const nextIds = new Set(entries.map((e) => Number(e.playerId)));
    const todayIds = new Set(team.roster.map((p) => p.id));
    const added = entries
      .filter((e) => !todayIds.has(Number(e.playerId)))
      .map((e) =>
        normalizePlayer(e.playerPoolEntry?.player, seasonId, {
          lineupSlotId: BENCH_SLOT_ID,
          onTeamId: team.id,
          status: 'ONTEAM',
        })
      );
    const dropped = team.roster.filter((p) => !nextIds.has(p.id));
    if (added.length || dropped.length) team.pendingMoves = { added, dropped };
    added.forEach((p) => incoming.add(p.id));
  }

  // Free Agents
  const freeAgents: NormalizedPlayer[] = (bundle.freeAgents?.players ?? [])
    .filter((entry: any) => entry?.player && !incoming.has(Number(entry.player.id)))
    .map((entry: any) =>
      normalizePlayer(entry.player, seasonId, {
        lineupSlotId: -1,
        onTeamId: 0,
        status: String(entry.status ?? 'FREEAGENT'),
      })
    );

  // Schedule
  const schedule: NormalizedMatchup[] = (rawLeague.schedule ?? []).map((m: any) => ({
    id: Number(m.id ?? 0),
    matchupPeriodId: Number(m.matchupPeriodId ?? 0),
    winner: String(m.winner ?? 'UNDECIDED'),
    home: normalizeMatchupSide(m.home),
    away: normalizeMatchupSide(m.away),
  }));

  // Pro Schedule & NBA Games Per Day
  const proSchedule: Record<number, Record<number, ProGame[]>> = {};
  const gameIdsByDay: Record<number, Set<number>> = {};
  for (const pt of bundle.proSchedule?.settings?.proTeams ?? []) {
    const ptId = Number(pt.id);
    if (!ptId) continue;
    proSchedule[ptId] = {};
    const bySp = pt.proGamesByScoringPeriod ?? {};
    for (const [spKey, games] of Object.entries<any>(bySp)) {
      const sp = Number(spKey);
      if (!Array.isArray(games)) continue;
      proSchedule[ptId][sp] = games.map((g: any) => {
        const gid = Number(g.id);
        if (!gameIdsByDay[sp]) gameIdsByDay[sp] = new Set();
        gameIdsByDay[sp].add(gid);
        return {
          id: gid,
          scoringPeriodId: sp,
          date: Number(g.date ?? 0),
          homeProTeamId: Number(g.homeProTeamId ?? 0),
          awayProTeamId: Number(g.awayProTeamId ?? 0),
          statsOfficial: Boolean(g.statsOfficial),
        };
      });
    }
  }
  const nbaGamesPerDay: Record<number, number> = {};
  for (const [spKey, set] of Object.entries(gameIdsByDay)) {
    nbaGamesPerDay[Number(spKey)] = set.size;
  }

  // Scoreboard
  const scoreboard = normalizeScoreboard(bundle.scoreboard);

  // Transactions (from mTransactions2 if present)
  const teamNameById = new Map(teams.map((t) => [t.id, t.name]));
  const playerNameById = new Map<number, string>();
  for (const t of teams) {
    for (const p of [...t.roster, ...(t.pendingMoves?.added ?? [])]) playerNameById.set(p.id, p.fullName);
  }
  for (const p of freeAgents) playerNameById.set(p.id, p.fullName);

  const transactions = (rawLeague.transactions ?? [])
    .filter((tx: any) => tx?.status === 'EXECUTED' && tx?.type !== 'ROSTER')
    .sort((a: any, b: any) => Number(b.processDate ?? b.proposedDate ?? 0) - Number(a.processDate ?? a.proposedDate ?? 0))
    .slice(0, 25)
    .map((tx: any) => {
      const items: any[] = tx.items ?? [];
      const addedPlayerNames = items
        .filter((it) => it.type === 'ADD')
        .map((it) => playerNameById.get(Number(it.playerId)) ?? `Player #${it.playerId}`);
      const droppedPlayerNames = items
        .filter((it) => it.type === 'DROP')
        .map((it) => playerNameById.get(Number(it.playerId)) ?? `Player #${it.playerId}`);
      const rawType = String(tx.type ?? 'FREEAGENT').toUpperCase();
      const type: 'ADD' | 'DROP' | 'TRADE' | 'WAIVER' =
        rawType.includes('TRADE')
          ? 'TRADE'
          : rawType.includes('WAIVER')
            ? 'WAIVER'
            : addedPlayerNames.length > 0
              ? 'ADD'
              : 'DROP';
      const tid = Number(tx.teamId ?? items[0]?.toTeamId ?? items[0]?.fromTeamId ?? 0);
      return {
        id: String(tx.id ?? Math.random()),
        date: Number(tx.processDate ?? tx.proposedDate ?? 0),
        type,
        teamId: tid,
        teamName: teamNameById.get(tid) ?? `Team ${tid}`,
        addedPlayerNames,
        droppedPlayerNames,
      };
    });

  return {
    leagueId: Number(rawLeague.id ?? bundle.leagueId),
    seasonId,
    capturedAt: bundle.capturedAt ?? new Date().toISOString(),
    source,
    currentMatchupPeriod,
    currentScoringPeriodId,
    settings,
    teams,
    freeAgents,
    schedule,
    proSchedule,
    nbaGamesPerDay,
    scoreboard,
    transactions,
  };
}

export function convertToNineCatDemo(data: NormalizedLeagueData): NormalizedLeagueData {
  const categories: ScoringCategoryConfig[] = NINE_CAT_DEFAULT_IDS.map((statId) => ({
    statId,
    abbrev: STATS_MAP[statId] ?? statId,
    points: 0,
    isReverseItem: statId === '11',
    isPercentage: Boolean(PERCENTAGE_STAT_COMPONENTS[statId]),
  }));

  return {
    ...data,
    source: 'demo-9cat',
    settings: {
      ...data.settings,
      name: `${data.settings.name} (9-Cat Demo)`,
      scoringFormat: 'H2H_MOST_CATEGORIES',
      isPointsLeague: false,
      scoringCategories: categories,
      scoringWeights: {},
    },
  };
}
