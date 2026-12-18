import type {
  NormalizedLeagueData,
  NormalizedPlayer,
  PlayoffScheduleReport,
  SeasonSimTeamResult,
  SeasonSimulationResult,
} from '../types';
import { buildPlayoffScheduleReport } from './playoffEngine';
import { getPlayerValue } from './valuationEngine';

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number, mean: number, stdDev: number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * stdDev;
}

/**
 * Simulates the entire rest of the regular season (using ESPN's exact schedule)
 * AND the playoff bracket (including 1st-round BYEs for Top-2 seeds when playoffTeamCount === 6,
 * weighted by each roster's actual NBA playoff schedule games!).
 */
export function simulateSeasonAndPlayoffs(
  data: NormalizedLeagueData,
  opts?: {
    trials?: number;
    seed?: number;
    rosterOverrides?: Record<number, NormalizedPlayer[]>;
    playoffReport?: PlayoffScheduleReport;
  }
): SeasonSimulationResult {
  const trials = opts?.trials ?? 1500;
  const rng = createRng(opts?.seed ?? 202799 + data.leagueId);
  const playoffReport = opts?.playoffReport ?? buildPlayoffScheduleReport(data);
  const proGamesByTeamWeek = new Map(
    playoffReport.nbaTeams.map((t) => [t.proTeamId, t.gamesByWeek])
  );

  const teams = data.teams;
  const n = teams.length;
  const idxByTeamId = new Map<number, number>();
  teams.forEach((t, idx) => idxByTeamId.set(t.id, idx));

  const activeSlotsCount = Math.max(5, data.settings.activeSlots.length);
  const regCount = data.settings.regSeasonMatchupCount;
  const playoffCount = Math.min(n, Math.max(2, data.settings.playoffTeamCount));
  const playoffWeeks = playoffReport.playoffWeeks;

  // Precompute each team's weekly expected scoring mean, std dev, and playoff week multipliers
  const teamMeans = new Float64Array(n);
  const teamStds = new Float64Array(n);
  const teamPlayoffWeekMults: number[][] = [];

  for (let i = 0; i < n; i++) {
    const t = teams[i];
    const roster = opts?.rosterOverrides?.[t.id] ?? t.roster;
    const sorted = [...roster]
      .filter((p) => p.playProbability > 0)
      .sort((a, b) => getPlayerValue(b, data.settings) - getPlayerValue(a, data.settings));
    const core = sorted.slice(0, Math.min(sorted.length, activeSlotsCount + 3));
    const coreSum = core.reduce(
      (s, p) =>
        s +
        (data.settings.isPointsLeague
          ? p.blendedFPG
          : Math.max(10, p.zScoreTotal * 4 + 28)),
      0
    );
    // Typical weekly active starts ~ activeSlotsCount * 3.1 games
    const avgPerStart = core.length > 0 ? coreSum / core.length : 25;
    const weeklyMean = avgPerStart * activeSlotsCount * 3.1;
    teamMeans[i] = Math.max(120, weeklyMean);
    teamStds[i] = Math.max(45, weeklyMean * 0.16);

    // Playoff schedule multiplier per playoff week (relative to average 3.4 games/player)
    const mults = playoffWeeks.map((w) => {
      if (core.length === 0) return 1.0;
      const avgGames =
        core.reduce((s, p) => s + (proGamesByTeamWeek.get(p.proTeamId)?.[w] ?? 3.4), 0) /
        core.length;
      return Math.max(0.75, Math.min(1.25, avgGames / 3.4));
    });
    teamPlayoffWeekMults.push(mults);
  }

  // Extract remaining regular-season matchups (including current week)
  const remMatchups: Array<{ hIdx: number; aIdx: number }> = [];
  for (const m of data.schedule) {
    if (
      m.matchupPeriodId >= data.currentMatchupPeriod &&
      m.matchupPeriodId <= regCount &&
      m.home &&
      m.away
    ) {
      const hIdx = idxByTeamId.get(m.home.teamId);
      const aIdx = idxByTeamId.get(m.away.teamId);
      if (hIdx !== undefined && aIdx !== undefined) {
        remMatchups.push({ hIdx, aIdx });
      }
    }
  }

  // Accumulators
  const sumWins = new Float64Array(n);
  const sumLosses = new Float64Array(n);
  const sumSeeds = new Float64Array(n);
  const playoffHits = new Int32Array(n);
  const byeHits = new Int32Array(n);
  const finalsHits = new Int32Array(n);
  const champHits = new Int32Array(n);

  const simWins = new Int32Array(n);
  const simLosses = new Int32Array(n);
  const simPts = new Float64Array(n);
  const order = Array.from({ length: n }, (_, i) => i);

  const playGame = (idxA: number, idxB: number, roundIdx: number): number => {
    const mA = teamPlayoffWeekMults[idxA]?.[roundIdx] ?? 1.0;
    const mB = teamPlayoffWeekMults[idxB]?.[roundIdx] ?? 1.0;
    const sA = sampleNormal(rng, teamMeans[idxA] * mA, teamStds[idxA]);
    const sB = sampleNormal(rng, teamMeans[idxB] * mB, teamStds[idxB]);
    return sA >= sB ? idxA : idxB;
  };

  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < n; i++) {
      simWins[i] = teams[i].record.wins;
      simLosses[i] = teams[i].record.losses;
      simPts[i] = teams[i].record.pointsFor;
    }

    for (let m = 0; m < remMatchups.length; m++) {
      const { hIdx, aIdx } = remMatchups[m];
      const hScore = sampleNormal(rng, teamMeans[hIdx], teamStds[hIdx]);
      const aScore = sampleNormal(rng, teamMeans[aIdx], teamStds[aIdx]);
      simPts[hIdx] += hScore;
      simPts[aIdx] += aScore;
      if (hScore >= aScore) {
        simWins[hIdx]++;
        simLosses[aIdx]++;
      } else {
        simWins[aIdx]++;
        simLosses[hIdx]++;
      }
    }

    // Rank seeds 1..N
    order.sort((a, b) => simWins[b] - simWins[a] || simPts[b] - simPts[a]);

    for (let seedPos = 0; seedPos < n; seedPos++) {
      const idx = order[seedPos];
      sumWins[idx] += simWins[idx];
      sumLosses[idx] += simLosses[idx];
      sumSeeds[idx] += seedPos + 1;
      if (seedPos < playoffCount) playoffHits[idx]++;
      if (playoffCount === 6 && seedPos < 2) byeHits[idx]++;
    }

    // Simulate Playoff Bracket
    if (playoffCount === 6 && n >= 6) {
      // Round 1: #3 vs #6, #4 vs #5 (#1 & #2 get BYE)
      const w36 = playGame(order[2], order[5], 0);
      const w45 = playGame(order[3], order[4], 0);
      // Semis: #1 vs w45, #2 vs w36
      const f1 = playGame(order[0], w45, 1);
      const f2 = playGame(order[1], w36, 1);
      finalsHits[f1]++;
      finalsHits[f2]++;
      const champ = playGame(f1, f2, 2);
      champHits[champ]++;
    } else if (playoffCount >= 4 && n >= 4) {
      const f1 = playGame(order[0], order[3], 0);
      const f2 = playGame(order[1], order[2], 0);
      finalsHits[f1]++;
      finalsHits[f2]++;
      const champ = playGame(f1, f2, 1);
      champHits[champ]++;
    } else if (n >= 2) {
      finalsHits[order[0]]++;
      finalsHits[order[1]]++;
      const champ = playGame(order[0], order[1], 0);
      champHits[champ]++;
    }
  }

  const results: SeasonSimTeamResult[] = teams.map((t, i) => ({
    teamId: t.id,
    teamName: t.name,
    abbrev: t.abbrev,
    currentWins: t.record.wins,
    currentLosses: t.record.losses,
    avgFinalWins: Number((sumWins[i] / trials).toFixed(1)),
    avgFinalLosses: Number((sumLosses[i] / trials).toFixed(1)),
    playoffProb: Number((playoffHits[i] / trials).toFixed(3)),
    byeProb: Number((byeHits[i] / trials).toFixed(3)),
    finalsProb: Number((finalsHits[i] / trials).toFixed(3)),
    champProb: Number((champHits[i] / trials).toFixed(3)),
    avgSeed: Number((sumSeeds[i] / trials).toFixed(2)),
    rosterPower: Math.round(teamMeans[i]),
  }));

  results.sort(
    (a, b) => b.champProb - a.champProb || b.avgFinalWins - a.avgFinalWins
  );

  return { trials, teams: results };
}
