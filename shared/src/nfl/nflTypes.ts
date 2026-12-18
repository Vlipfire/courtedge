import type { NBALiveGame } from '../types';
import type { NflPosition } from './nflConstants';

export type NflPlatform = 'sleeper' | 'espn' | 'demo';
export type NflLeagueMode = 'DYNASTY' | 'KEEPER' | 'REDRAFT';
export type NflAgeCurveTier = 'ASCENDING' | 'PRIME' | 'PEAK' | 'DECLINING' | 'CLIFF';
export type NflTeamTier = 'CONTENDER' | 'RETOOL' | 'REBUILDER';

export interface CompactNflPlayerEntry {
  n: string; // fullName
  p: NflPosition; // position
  t: string; // NFL team abbrev
  a: number | null; // age
  e: number; // yearsExp
  i: string | null; // injuryStatus
  d: number | null; // depthOrder
  r: number; // searchRank
}

export interface NflDraftPick {
  id: string; // e.g. "2027-R1-orig3"
  season: number;
  round: number;
  originalRosterId: number;
  ownerRosterId: number;
  originalOwnerName: string;
  tier: 'EARLY' | 'MID' | 'LATE';
  dynastyValue: number;
  label: string; // e.g. "2027 Early 1st (orig. HobbitHunter)"
}

export interface FantasyCalcEntry {
  sleeperId: string | null;
  espnId: string | null;
  name: string;
  position: string;
  dynastyValue: number;
  redraftValue: number;
  overallRank: number;
  positionRank: number;
  trend30Day: number;
  age: number | null;
  team: string | null;
}

export interface FantasyCalcMarketData {
  fetchedAt: string;
  numQbs: 1 | 2;
  numTeams: number;
  ppr: number;
  maxDynastyValue: number;
  maxRedraftValue: number;
  bySleeperId: Record<string, FantasyCalcEntry>;
  byEspnId: Record<string, FantasyCalcEntry>;
  byName: Record<string, FantasyCalcEntry>;
  picks: Record<string, number>; // e.g. "2027-R1-EARLY", "2028-R1-ANY"
}

export interface NflNormalizedPlayer {
  id: string;
  fullName: string;
  position: NflPosition;
  team: string;
  age: number | null;
  yearsExp: number;
  injuryStatus: string;
  playProbability: number;
  depthOrder: number | null;
  searchRank: number;
  isStarter: boolean;
  isIR: boolean;
  isTaxi: boolean;
  ownerRosterId: number; // 0 if FA
  trendingAdds: number;
  // Populated by nflNormalizer & nflValuationEngine
  healthyWeeklyProjPts: number;
  weeklyProjPts: number;
  seasonFpts: number;
  gamesPlayed: number;
  seasonPpg: number;
  trend30Day: number;
  projSource: 'sleeper' | 'espn' | 'model';
  valueSource: 'custom' | 'fantasycalc' | 'model';
  winNowValue: number; // 0..1000
  dynastyValue: number; // 0..10000
  ageCurveTier: NflAgeCurveTier;
  rankDynasty: number;
  rankRedraft: number;
}

export interface NflNormalizedTeam {
  rosterId: number;
  ownerId: string;
  teamName: string;
  ownerName: string;
  wins: number;
  losses: number;
  ties: number;
  fpts: number;
  ppts: number; // Potential Points (MaxPF)
  faabRemaining: number;
  players: NflNormalizedPlayer[];
  picks: NflDraftPick[];
}

export interface NflMatchupSide {
  rosterId: number;
  points: number;
  starters: string[];
}

export interface NflMatchup {
  matchupId: number;
  week: number;
  sides: NflMatchupSide[];
}

export interface NflLeagueTransaction {
  id: string;
  week: number;
  type: 'trade' | 'waiver' | 'free_agent';
  createdAt: number;
  teamNames: string[];
  addedNames: string[];
  droppedNames: string[];
  tradeSides?: Array<{
    rosterId: number;
    teamName: string;
    receivedPlayers: string[];
    receivedPicks: string[];
    totalDynastyValue: number;
  }>;
  winnerTeamName?: string;
}

export interface NflNormalizedLeagueData {
  platform: NflPlatform;
  leagueId: string;
  previousLeagueId?: string;
  season: string;
  currentWeek: number;
  name: string;
  mode: NflLeagueMode;
  isSuperflex: boolean;
  tePremium: number; // e.g. 0.5 for 1.5 PPR TE
  ppr: number; // 0, 0.5, 1.0
  passTdPts: number; // 4, 5, 6
  faabBudget: number;
  irSlots: number;
  taxiSlots: number;
  draftRounds: number;
  starterSlots: string[]; // e.g. ['QB','RB','RB','WR','WR','TE','FLEX','FLEX','FLEX','K','DEF']
  scoringSettings: Record<string, number>;
  fantasyCalc?: FantasyCalcMarketData | null;
  valuationSource: 'custom' | 'fantasycalc' | 'model';
  scoringSource: 'sleeper-exact' | 'espn-exact' | 'model';
  teams: NflNormalizedTeam[];
  freeAgents: NflNormalizedPlayer[];
  matchups: NflMatchup[];
  scoreboard: NBALiveGame[];
  transactions: NflLeagueTransaction[];
  source: 'live' | 'cache' | 'snapshot' | 'demo-redraft';
  capturedAt: string;
}

export interface RawSleeperBundle {
  capturedAt: string;
  leagueId: string;
  currentWeek: number;
  league: any;
  rosters: any[];
  users: any[];
  matchups: any[];
  tradedPicks: any[];
  trendingAdd: Array<{ player_id: string; count: number }>;
  transactions?: any[];
  scoreboard: any;
  seasonStats?: Record<string, Record<string, number>>;
  weekProjections?: Record<string, Record<string, number>>;
  fantasyCalc?: FantasyCalcMarketData | null;
}

export interface SleeperLeagueSummary {
  leagueId: string;
  name: string;
  season: string;
  mode: NflLeagueMode;
  totalRosters: number;
  isSuperflex: boolean;
}

// --- NFL Engine Outputs ---

export interface NflPositionalAudit {
  position: 'QB' | 'RB' | 'WR' | 'TE';
  starterValue: number;
  dynastyValue: number;
  avgAge: number;
  leagueRank: number;
  grade: 'ELITE' | 'STRONG' | 'AVERAGE' | 'WEAK';
}

export interface NflTeamPowerRow {
  rosterId: number;
  teamName: string;
  ownerName: string;
  record: string;
  winNowScore: number;
  dynastyScore: number;
  draftCapitalScore: number;
  totalAssetScore: number;
  avgStarterAge: number;
  maxPf: number;
  maxPfEfficiency: number; // fpts / ppts %
  tier: NflTeamTier;
  winNowRank: number;
  dynastyRank: number;
}

export interface NflRosterAuditReport {
  rosterId: number;
  tier: NflTeamTier;
  winNowRank: number;
  dynastyRank: number;
  avgStarterAge: number;
  draftCapitalScore: number;
  maxPfEfficiency: number;
  positionalBreakdown: NflPositionalAudit[];
  sellBeforeCliff: NflNormalizedPlayer[];
  cornerstones: NflNormalizedPlayer[];
  directives: Array<{
    severity: 'ACTION' | 'STRATEGY' | 'OPPORTUNITY';
    title: string;
    detail: string;
  }>;
  powerMatrix: NflTeamPowerRow[];
}

export interface NflTradeEvaluation {
  myRosterId: number;
  partnerRosterId: number;
  myOutgoingPlayers: NflNormalizedPlayer[];
  myIncomingPlayers: NflNormalizedPlayer[];
  myOutgoingPicks: NflDraftPick[];
  myIncomingPicks: NflDraftPick[];
  dynastyDelta: number;
  dynastyDeltaPct: number;
  dynastyVerdict: 'STRONG_WIN' | 'SLIGHT_WIN' | 'FAIR' | 'SLIGHT_LOSS' | 'STRONG_LOSS';
  winNowDelta: number;
  winNowVerdict: 'STRONG_WIN' | 'SLIGHT_WIN' | 'FAIR' | 'SLIGHT_LOSS' | 'STRONG_LOSS';
  avgAgeDelta: number;
  studPremiumNote: string | null;
  contextNote: string;
}

export interface NflSmartTrade {
  partnerRosterId: number;
  partnerTeamName: string;
  partnerTier: NflTeamTier;
  giveLabel: string;
  receiveLabel: string;
  rationale: string;
  dynastyDelta: number;
  winNowDelta: number;
}

export interface NflSlotAssignment {
  slot: string;
  player: NflNormalizedPlayer | null;
  projectedPts: number;
}

export interface NflLineupAudit {
  assignments: NflSlotAssignment[];
  benched: NflNormalizedPlayer[];
  actualProjectedPts: number;
  optimalProjectedPts: number;
  potentialGain: number;
  alerts: Array<{
    id: string;
    severity: 'CRITICAL' | 'OPTIMIZE' | 'OPPORTUNITY' | 'WATCH';
    title: string;
    detail: string;
  }>;
}

export interface NflMatchupSimulation {
  week: number;
  myRosterId: number;
  oppRosterId: number | null;
  oppTeamName: string;
  isBye: boolean;
  winProb: number;
  tieProb: number;
  lossProb: number;
  myCurrentPts: number;
  oppCurrentPts: number;
  myProjectedPts: number;
  oppProjectedPts: number;
  myLineup: NflSlotAssignment[];
  oppLineup: NflSlotAssignment[];
}

export interface NflWaiverTarget {
  player: NflNormalizedPlayer;
  stashScore: number;
  winNowScore: number;
  recommendedFaabPct: number;
  recommendedFaabDollars: number;
  tag: 'DYNASTY_STASH' | 'WIN_NOW' | 'HANDCUFF' | 'TAXI_GEM';
  reason: string;
}

export interface NflWaiverReport {
  faabBudget: number;
  faabRemaining: number;
  dynastyStashes: NflWaiverTarget[];
  winNowAdds: NflWaiverTarget[];
}

export interface NflUserPreferences {
  platform: NflPlatform;
  leagueId: string;
  espnSeason: number;
  selectedRosterId: number;
  lens: 'DYNASTY' | 'REDRAFT';
  redraftDemo: boolean;
}
