import { optimizeNflLineup } from './nflMatchupEngine';
import type {
  NflNormalizedLeagueData,
  NflPositionalAudit,
  NflRosterAuditReport,
  NflTeamPowerRow,
  NflTeamTier,
} from './nflTypes';

const CORE_POSITIONS = ['QB', 'RB', 'WR', 'TE'] as const;

export function buildNflRosterAudit(
  rosterId: number,
  data: NflNormalizedLeagueData
): NflRosterAuditReport {
  const teams = data.teams;
  const n = Math.max(1, teams.length);

  // Compute league-wide power rows using each team's legal optimal starting lineup
  const rawRows = teams.map((t) => {
    const corePlayers = t.players.filter(
      (p) => p.position !== 'K' && p.position !== 'DEF'
    );
    const opt = optimizeNflLineup(t.players, data.starterSlots);
    const legalCoreStarters = opt.assignments
      .map((a) => a.player)
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.position !== 'K' && p.position !== 'DEF'));

    const winNowScore = Number(opt.totalPts.toFixed(1));
    const dynastyScore = Math.round(
      corePlayers.reduce((s, p) => s + p.dynastyValue, 0)
    );
    const draftCapitalScore = Math.round(
      t.picks.reduce((s, pk) => s + pk.dynastyValue, 0)
    );
    const aged = legalCoreStarters.filter((p) => p.age != null && p.age > 0);
    const avgStarterAge =
      aged.length > 0
        ? Number(
            (aged.reduce((s, p) => s + (p.age ?? 25), 0) / aged.length).toFixed(1)
          )
        : 25.5;
    const maxPfEfficiency =
      t.ppts > 0 ? Math.min(100, Math.round((t.fpts / t.ppts) * 100)) : 85;

    return {
      rosterId: t.rosterId,
      teamName: t.teamName,
      ownerName: t.ownerName,
      record: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`,
      winNowScore,
      dynastyScore,
      draftCapitalScore,
      totalAssetScore: dynastyScore + draftCapitalScore,
      avgStarterAge,
      maxPf: Number(t.ppts.toFixed(1)),
      maxPfEfficiency,
      tier: 'RETOOL' as NflTeamTier,
      winNowRank: 0,
      dynastyRank: 0,
    };
  });

  const byWinNow = [...rawRows].sort((a, b) => b.winNowScore - a.winNowScore);
  byWinNow.forEach((r, idx) => {
    r.winNowRank = idx + 1;
  });
  const byDynasty = [...rawRows].sort(
    (a, b) => b.totalAssetScore - a.totalAssetScore
  );
  byDynasty.forEach((r, idx) => {
    r.dynastyRank = idx + 1;
  });

  const contenderCut = Math.max(2, Math.round(n * 0.35));
  const rebuilderCut = Math.max(contenderCut + 1, Math.round(n * 0.68));
  for (const r of rawRows) {
    if (r.winNowRank <= contenderCut) r.tier = 'CONTENDER';
    else if (r.winNowRank >= rebuilderCut) r.tier = 'REBUILDER';
    else r.tier = 'RETOOL';
  }

  const powerMatrix: NflTeamPowerRow[] = [...rawRows].sort(
    (a, b) => a.dynastyRank - b.dynastyRank
  );

  const myRow =
    powerMatrix.find((r) => r.rosterId === rosterId) ?? powerMatrix[0];
  const myTeam =
    teams.find((t) => t.rosterId === myRow.rosterId) ?? teams[0];

  // Positional breakdown across league
  const positionalBreakdown: NflPositionalAudit[] = CORE_POSITIONS.map((pos) => {
    const posScores = teams.map((t) => {
      const list = t.players
        .filter((p) => p.position === pos)
        .sort((a, b) => b.dynastyValue - a.dynastyValue);
      const topCount = pos === 'QB' || pos === 'TE' ? 2 : 4;
      const top = list.slice(0, topCount);
      const dynVal = top.reduce((s, p) => s + p.dynastyValue, 0);
      const startVal = top.reduce((s, p) => s + p.winNowValue, 0);
      const aged = top.filter((p) => p.age != null && p.age > 0);
      const avgAge =
        aged.length > 0
          ? Number(
              (aged.reduce((s, p) => s + (p.age ?? 25), 0) / aged.length).toFixed(1)
            )
          : 25.0;
      return { rosterId: t.rosterId, dynVal, startVal, avgAge };
    });

    const sorted = [...posScores].sort((a, b) => b.dynVal - a.dynVal);
    const myIdx = sorted.findIndex((x) => x.rosterId === myTeam.rosterId);
    const mine = sorted[myIdx] ?? sorted[0];
    const leagueRank = myIdx + 1;
    const grade: NflPositionalAudit['grade'] =
      leagueRank <= Math.ceil(n * 0.25)
        ? 'ELITE'
        : leagueRank <= Math.ceil(n * 0.5)
          ? 'STRONG'
          : leagueRank <= Math.ceil(n * 0.75)
            ? 'AVERAGE'
            : 'WEAK';

    return {
      position: pos,
      starterValue: Math.round(mine.startVal),
      dynastyValue: Math.round(mine.dynVal),
      avgAge: mine.avgAge,
      leagueRank,
      grade,
    };
  });

  const sellBeforeCliff = myTeam.players
    .filter(
      (p) =>
        (p.ageCurveTier === 'DECLINING' || p.ageCurveTier === 'CLIFF') &&
        p.winNowValue >= 220 &&
        p.position !== 'K' &&
        p.position !== 'DEF'
    )
    .sort((a, b) => b.winNowValue - a.winNowValue)
    .slice(0, 5);

  const cornerstones = myTeam.players
    .filter(
      (p) =>
        (p.ageCurveTier === 'ASCENDING' || p.ageCurveTier === 'PRIME') &&
        p.dynastyValue >= 3500 &&
        p.position !== 'K' &&
        p.position !== 'DEF'
    )
    .sort((a, b) => b.dynastyValue - a.dynastyValue)
    .slice(0, 6);

  const directives: NflRosterAuditReport['directives'] = [];
  if (myRow.tier === 'CONTENDER') {
    directives.push({
      severity: 'STRATEGY',
      title: `Contender Window Active (#${myRow.winNowRank} Win-Now)`,
      detail: `Your starting lineup is championship-caliber. Consider flipping late 2027/2028 picks for proven FLEX/RB hammer upgrades.`,
    });
  } else if (myRow.tier === 'REBUILDER') {
    directives.push({
      severity: 'STRATEGY',
      title: `Rebuilder Mode (#${myRow.winNowRank} Win-Now, #${myRow.dynastyRank} Dynasty)`,
      detail: `Prioritize young WRs, rookie picks, and keeping MaxPF lean. Move aging RBs to Contenders before value cliffs.`,
    });
  } else {
    directives.push({
      severity: 'STRATEGY',
      title: `Retool / Fringe Tier (#${myRow.winNowRank} Win-Now)`,
      detail: `Avoid trading away 1st-round picks unless you add a true top-12 difference maker; target ascending 22–25yo WRs/TEs.`,
    });
  }

  if (sellBeforeCliff.length > 0 && myRow.tier !== 'CONTENDER') {
    directives.push({
      severity: 'ACTION',
      title: `Sell Aging Assets Before Cliff (${sellBeforeCliff.slice(0, 2).map((p) => p.fullName).join(', ')})`,
      detail: `Convert veteran win-now production into 2027/2028 draft picks or ascending players.`,
    });
  }

  if (data.tePremium > 0) {
    const teAudit = positionalBreakdown.find((p) => p.position === 'TE');
    if (teAudit && teAudit.grade === 'WEAK') {
      directives.push({
        severity: 'OPPORTUNITY',
        title: `TE Premium Gap (${1 + data.tePremium} PPR for TEs)`,
        detail: `Your TE room ranks #${teAudit.leagueRank}/${n}. Upgrading to a high-target TE gives an outsized weekly edge in this format.`,
      });
    }
  }

  const taxiGems = myTeam.players.filter((p) => p.isTaxi && p.winNowValue >= 280);
  if (taxiGems.length > 0 && myRow.tier === 'CONTENDER') {
    directives.push({
      severity: 'OPPORTUNITY',
      title: `Taxi Squad Promotion Candidate: ${taxiGems[0].fullName}`,
      detail: `Projected ${taxiGems[0].weeklyProjPts} pts/wk sitting on Taxi — consider promoting for playoff/FLEX depth.`,
    });
  }

  return {
    rosterId: myTeam.rosterId,
    tier: myRow.tier,
    winNowRank: myRow.winNowRank,
    dynastyRank: myRow.dynastyRank,
    avgStarterAge: myRow.avgStarterAge,
    draftCapitalScore: myRow.draftCapitalScore,
    maxPfEfficiency: myRow.maxPfEfficiency,
    positionalBreakdown,
    sellBeforeCliff,
    cornerstones,
    directives,
    powerMatrix,
  };
}
