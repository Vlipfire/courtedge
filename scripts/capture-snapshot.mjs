import fs from 'node:fs';
import path from 'node:path';

const SEASON = 2027;
const LEAGUE_ID = 174724;

function trimPlayer(p) {
  if (!p) return null;
  const keepStatIds = new Set([
    `00${SEASON}`,
    `01${SEASON}`,
    `02${SEASON}`,
    `03${SEASON}`,
    `10${SEASON}`,
  ]);
  return {
    id: p.id,
    fullName: p.fullName,
    proTeamId: p.proTeamId ?? 0,
    defaultPositionId: p.defaultPositionId ?? 1,
    eligibleSlots: p.eligibleSlots ?? [],
    injuryStatus: p.injuryStatus ?? 'ACTIVE',
    injured: Boolean(p.injured),
    ownership: p.ownership
      ? {
          percentOwned: p.ownership.percentOwned ?? 0,
          percentStarted: p.ownership.percentStarted ?? 0,
          percentChange: p.ownership.percentChange ?? 0,
          averageDraftPosition: p.ownership.averageDraftPosition ?? 0,
        }
      : undefined,
    stats: (p.stats ?? [])
      .filter((s) => keepStatIds.has(s.id))
      .map((s) => ({
        id: s.id,
        seasonId: s.seasonId,
        statSourceId: s.statSourceId,
        statSplitTypeId: s.statSplitTypeId,
        appliedAverage: s.appliedAverage,
        appliedTotal: s.appliedTotal,
        stats: s.stats ?? {},
        averageStats: s.averageStats ?? undefined,
      })),
  };
}

async function main() {
  console.log('Fetching live snapshot (exactly 4 GET requests)...');
  const leagueUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${SEASON}/segments/0/leagues/${LEAGUE_ID}?view=mSettings&view=mTeam&view=mRoster&view=mMatchup&view=mMatchupScore&view=mStatus`;
  const faUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${SEASON}/segments/0/leagues/${LEAGUE_ID}?view=kona_player_info`;
  const schedUrl = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${SEASON}?view=kona_game_state&view=proTeamSchedules_wl`;
  const sbUrl = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard`;

  const faFilter = JSON.stringify({
    players: {
      filterStatus: { value: ['FREEAGENT', 'WAIVERS'] },
      limit: 100,
      offset: 0,
      sortPercOwned: { sortAsc: false, sortPriority: 1 },
    },
  });

  const [leagueRes, faRes, schedRes, sbRes] = await Promise.all([
    fetch(leagueUrl),
    fetch(faUrl, { headers: { 'X-Fantasy-Filter': faFilter } }),
    fetch(schedUrl),
    fetch(sbUrl),
  ]);

  if (!leagueRes.ok || !faRes.ok || !schedRes.ok || !sbRes.ok) {
    throw new Error(
      `HTTP error: league=${leagueRes.status} fa=${faRes.status} sched=${schedRes.status} sb=${sbRes.status}`
    );
  }

  const [leagueRaw, faRaw, schedRaw, sbRaw] = await Promise.all([
    leagueRes.json(),
    faRes.json(),
    schedRes.json(),
    sbRes.json(),
  ]);

  const trimmedLeague = {
    id: leagueRaw.id,
    seasonId: leagueRaw.seasonId,
    scoringPeriodId: leagueRaw.scoringPeriodId,
    status: {
      currentMatchupPeriod: leagueRaw.status?.currentMatchupPeriod ?? 1,
      finalScoringPeriod: leagueRaw.status?.finalScoringPeriod ?? 175,
      firstScoringPeriod: leagueRaw.status?.firstScoringPeriod ?? 1,
      isActive: leagueRaw.status?.isActive ?? true,
      latestScoringPeriod: leagueRaw.status?.latestScoringPeriod ?? leagueRaw.scoringPeriodId,
    },
    settings: {
      name: leagueRaw.settings?.name ?? `League ${LEAGUE_ID}`,
      size: leagueRaw.settings?.size ?? leagueRaw.teams?.length ?? 8,
      scoringSettings: leagueRaw.settings?.scoringSettings,
      rosterSettings: leagueRaw.settings?.rosterSettings,
      scheduleSettings: leagueRaw.settings?.scheduleSettings,
      acquisitionSettings: leagueRaw.settings?.acquisitionSettings,
      tradeSettings: leagueRaw.settings?.tradeSettings,
    },
    teams: (leagueRaw.teams ?? []).map((t) => ({
      id: t.id,
      abbrev: t.abbrev,
      name: t.name,
      logo: t.logo,
      playoffSeed: t.playoffSeed,
      rankCalculatedFinal: t.rankCalculatedFinal,
      record: t.record,
      points: t.points,
      transactionCounter: t.transactionCounter,
      roster: {
        entries: (t.roster?.entries ?? []).map((e) => ({
          playerId: e.playerId,
          lineupSlotId: e.lineupSlotId,
          acquisitionType: e.acquisitionType,
          playerPoolEntry: {
            id: e.playerPoolEntry?.id ?? e.playerId,
            onTeamId: e.playerPoolEntry?.onTeamId ?? t.id,
            status: e.playerPoolEntry?.status ?? 'ONTEAM',
            player: trimPlayer(e.playerPoolEntry?.player),
          },
        })),
      },
    })),
    schedule: (leagueRaw.schedule ?? []).map((m) => ({
      id: m.id,
      matchupPeriodId: m.matchupPeriodId,
      winner: m.winner,
      home: m.home
        ? {
            teamId: m.home.teamId,
            totalPoints: m.home.totalPoints,
            totalPointsLive: m.home.totalPointsLive,
            totalProjectedPointsLive: m.home.totalProjectedPointsLive,
            cumulativeScore: m.home.cumulativeScore,
            pointsByScoringPeriod: m.home.pointsByScoringPeriod,
          }
        : undefined,
      away: m.away
        ? {
            teamId: m.away.teamId,
            totalPoints: m.away.totalPoints,
            totalPointsLive: m.away.totalPointsLive,
            totalProjectedPointsLive: m.away.totalProjectedPointsLive,
            cumulativeScore: m.away.cumulativeScore,
            pointsByScoringPeriod: m.away.pointsByScoringPeriod,
          }
        : undefined,
    })),
  };

  const trimmedFA = {
    players: (faRaw.players ?? []).map((p) => ({
      id: p.id,
      onTeamId: p.onTeamId ?? 0,
      status: p.status ?? 'FREEAGENT',
      player: trimPlayer(p.player),
    })),
  };

  const trimmedSchedule = {
    currentScoringPeriod: schedRaw.currentScoringPeriod,
    settings: {
      proTeams: (schedRaw.settings?.proTeams ?? []).map((pt) => ({
        id: pt.id,
        abbrev: pt.abbrev,
        location: pt.location,
        name: pt.name,
        proGamesByScoringPeriod: pt.proGamesByScoringPeriod ?? {},
      })),
    },
  };

  const trimmedScoreboard = {
    events: (sbRaw.events ?? []).map((ev) => ({
      id: ev.id,
      date: ev.date,
      name: ev.name,
      shortName: ev.shortName,
      status: ev.status,
      competitions: (ev.competitions ?? []).slice(0, 1).map((c) => ({
        competitors: (c.competitors ?? []).map((comp) => ({
          homeAway: comp.homeAway,
          score: comp.score,
          team: {
            id: comp.team?.id,
            abbreviation: comp.team?.abbreviation,
            displayName: comp.team?.displayName,
          },
        })),
      })),
    })),
  };

  const bundle = {
    capturedAt: new Date().toISOString(),
    leagueId: LEAGUE_ID,
    seasonId: SEASON,
    league: trimmedLeague,
    freeAgents: trimmedFA,
    proSchedule: trimmedSchedule,
    scoreboard: trimmedScoreboard,
  };

  const outPath = path.resolve('shared/src/data/league174724Snapshot.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(bundle));
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Saved snapshot to ${outPath} (${kb} KB)`);
  console.log(
    `Teams: ${trimmedLeague.teams.length}, FA: ${trimmedFA.players.length}, Schedule entries: ${trimmedLeague.schedule.length}, Scoreboard events: ${trimmedScoreboard.events.length}`
  );
  console.log(
    `Current matchup period: ${trimmedLeague.status.currentMatchupPeriod}, scoringPeriodId: ${trimmedLeague.scoringPeriodId}, matchupPeriods[9]:`,
    trimmedLeague.settings.scheduleSettings?.matchupPeriods?.[String(trimmedLeague.status.currentMatchupPeriod)]
  );
  console.log(
    `Sample team[0] transactionCounter:`,
    trimmedLeague.teams[0]?.transactionCounter
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
