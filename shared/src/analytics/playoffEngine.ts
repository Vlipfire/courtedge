import { OFF_NIGHT_MAX_GAMES, PRO_TEAM_MAP } from '../constants';
import type {
  FantasyPlayoffReadinessRow,
  NormalizedLeagueData,
  PlayoffScheduleReport,
  PlayoffTeamScheduleRow,
} from '../types';

export function buildPlayoffScheduleReport(
  data: NormalizedLeagueData
): PlayoffScheduleReport {
  const playoffWeeks =
    data.settings.playoffMatchupPeriods.length > 0
      ? data.settings.playoffMatchupPeriods
      : [22, 23, 24];
  const mpNow = data.currentMatchupPeriod;
  const upcomingWeeks = [mpNow + 1, mpNow + 2, mpNow + 3, mpNow + 4].filter(
    (w) => Boolean(data.settings.matchupPeriods[w])
  );

  const allWeeksToInspect = Array.from(new Set([...upcomingWeeks, ...playoffWeeks]));
  const nbaTeams: PlayoffTeamScheduleRow[] = [];

  for (let proTeamId = 1; proTeamId <= 30; proTeamId++) {
    const abbrev = PRO_TEAM_MAP[proTeamId] ?? `T${proTeamId}`;
    const teamSched = data.proSchedule[proTeamId] ?? {};
    const gamesByWeek: Record<number, number> = {};

    for (const w of allWeeksToInspect) {
      const sps = data.settings.matchupPeriods[w] ?? [];
      let count = 0;
      for (const sp of sps) {
        if ((teamSched[sp]?.length ?? 0) > 0) count++;
      }
      gamesByWeek[w] = count;
    }

    let totalPlayoffGames = 0;
    let offNightPlayoffGames = 0;
    let b2bCount = 0;

    for (const w of playoffWeeks) {
      const sps = data.settings.matchupPeriods[w] ?? [];
      for (const sp of sps) {
        const hasGame = (teamSched[sp]?.length ?? 0) > 0;
        if (!hasGame) continue;
        totalPlayoffGames++;
        const nbaDayGames = data.nbaGamesPerDay[sp] ?? 0;
        if (nbaDayGames > 0 && nbaDayGames <= OFF_NIGHT_MAX_GAMES) {
          offNightPlayoffGames++;
        }
        if ((teamSched[sp - 1]?.length ?? 0) > 0) {
          b2bCount++;
        }
      }
    }

    // Score 0..100 based on total playoff games + off-night games - slight B2B rest penalty
    const expectedGames = playoffWeeks.length * 3.5;
    const rawGrade =
      50 +
      (totalPlayoffGames - expectedGames) * 14 +
      offNightPlayoffGames * 4 -
      b2bCount * 2;
    const grade = Math.max(10, Math.min(100, Math.round(rawGrade)));
    const tier: PlayoffTeamScheduleRow['tier'] =
      grade >= 78 ? 'ELITE' : grade >= 60 ? 'GOOD' : grade >= 42 ? 'AVERAGE' : 'POOR';

    nbaTeams.push({
      proTeamId,
      abbrev,
      totalPlayoffGames,
      offNightPlayoffGames,
      b2bCount,
      gamesByWeek,
      grade,
      tier,
    });
  }

  nbaTeams.sort(
    (a, b) =>
      b.totalPlayoffGames - a.totalPlayoffGames ||
      b.offNightPlayoffGames - a.offNightPlayoffGames ||
      b.grade - a.grade
  );

  const teamById = new Map(nbaTeams.map((t) => [t.proTeamId, t]));

  const fantasyReadiness: FantasyPlayoffReadinessRow[] = data.teams.map((t) => {
    let totalRosterPlayoffGames = 0;
    let offNightRosterGames = 0;
    let gradeSum = 0;
    let count = 0;
    for (const p of t.roster) {
      const row = teamById.get(p.proTeamId);
      if (!row) continue;
      totalRosterPlayoffGames += row.totalPlayoffGames;
      offNightRosterGames += row.offNightPlayoffGames;
      gradeSum += row.grade;
      count++;
    }
    return {
      teamId: t.id,
      teamName: t.name,
      abbrev: t.abbrev,
      totalRosterPlayoffGames,
      offNightRosterGames,
      avgGrade: count > 0 ? Math.round(gradeSum / count) : 50,
      rank: 0,
    };
  });

  fantasyReadiness.sort(
    (a, b) =>
      b.totalRosterPlayoffGames - a.totalRosterPlayoffGames ||
      b.offNightRosterGames - a.offNightRosterGames
  );
  fantasyReadiness.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  return {
    playoffWeeks,
    upcomingWeeks,
    nbaTeams,
    fantasyReadiness,
    tradeForProTeams: nbaTeams.slice(0, 6).map((t) => t.abbrev),
    tradeAwayProTeams: nbaTeams.slice(-6).reverse().map((t) => t.abbrev),
  };
}
