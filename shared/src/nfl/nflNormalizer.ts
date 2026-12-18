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
    return {
      id: String(ev.id ?? ''),
      date: String(ev.date ?? ''),
      shortName: String(ev.shortName ?? ev.name ?? ''),
      statusState: state === 'in' || state === 'post' ? state : 'pre',
      statusDetail: String(
        ev.status?.type?.shortDetail ?? ev.status?.type?.description ?? ''
      ),
      homeAbbrev: String(home?.team?.abbreviation ?? ''),
      homeScore: String(home?.score ?? '0'),
      awayAbbrev: String(away?.team?.abbreviation ?? ''),
      awayScore: String(away?.score ?? '0'),
    };
  });
}

function makePlayerFromCompact(
  id: string,
  opts: {
    ownerRosterId: number;
    isStarter: boolean;
    isIR: boolean;
    isTaxi: boolean;
    trendingAdds: number;
  }
): NflNormalizedPlayer {
  const entry = COMPACT_PLAYERS[id];
  const injRaw = String(entry?.i ?? 'ACTIVE').toUpperCase();
  const injuryStatus = injRaw === 'NULL' || !injRaw ? 'ACTIVE' : injRaw;
  const playProb = NFL_INJURY_PLAY_PROB[injuryStatus] ?? 1.0;

  return {
    id,
    fullName: entry?.n ?? `Player #${id}`,
    position: (entry?.p ?? 'WR') as NflPosition,
    team: entry?.t ?? 'FA',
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
    weeklyProjPts: 0,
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
    const pctOwned = Number(p?.ownership?.percentOwned ?? 0);
    return {
      id: `espn-${p?.id ?? 0}`,
      fullName: String(p?.fullName ?? 'Unknown Player'),
      position: pos,
      team: ESPN_NFL_PRO_TEAM_MAP[Number(p?.proTeamId ?? 0)] ?? 'FA',
      age: null,
      yearsExp: 2,
      injuryStatus: inj,
      playProbability: NFL_INJURY_PLAY_PROB[inj] ?? 1.0,
      depthOrder: pctOwned > 50 ? 1 : 2,
      searchRank: Math.max(1, Math.round(350 - pctOwned * 3.2)),
      isStarter: slotId !== 20 && slotId !== 21 && slotId >= 0,
      isIR: slotId === 21,
      isTaxi: false,
      ownerRosterId: rosterId,
      trendingAdds: 0,
      weeklyProjPts: 0,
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
