export type ScoringFormat =
  | 'H2H_POINTS'
  | 'H2H_CATEGORY'
  | 'H2H_MOST_CATEGORIES'
  | 'ROTO';

export type StatLine = Record<string, number>;

export interface ScoringCategoryConfig {
  statId: string;
  abbrev: string;
  points: number;
  isReverseItem: boolean;
  isPercentage: boolean;
}

export interface NormalizedSettings {
  name: string;
  size: number;
  scoringFormat: ScoringFormat;
  isPointsLeague: boolean;
  scoringCategories: ScoringCategoryConfig[];
  scoringWeights: Record<string, number>;
  lineupSlotCounts: Record<number, number>;
  activeSlots: number[]; // expanded list of active slot IDs, e.g. [0,1,2,3,4,11]
  benchSlotCount: number;
  irSlotCount: number;
  matchupAcquisitionLimit: number; // -1 means unlimited
  matchupLimitPerScoringPeriod: boolean;
  seasonAcquisitionLimit: number;
  faab: boolean;
  regSeasonMatchupCount: number;
  playoffTeamCount: number;
  playoffMatchupPeriodLength: number;
  matchupPeriods: Record<number, number[]>; // matchupPeriodId -> scoringPeriodIds[]
  playoffMatchupPeriods: number[];
  tradeDeadlineMs?: number;
}

export interface PlayerStatSplits {
  season: StatLine;
  seasonGP: number;
  last7: StatLine;
  last7GP: number;
  last15: StatLine;
  last15GP: number;
  last30: StatLine;
  last30GP: number;
  projected: StatLine;
  blended: StatLine;
}

export interface NormalizedPlayer {
  id: number;
  fullName: string;
  proTeamId: number;
  proTeamAbbrev: string;
  defaultPositionId: number;
  position: string;
  eligibleSlots: number[];
  lineupSlotId: number; // 0..11 active, 12 BE, 13 IR, -1 FA
  injuryStatus: string;
  injured: boolean;
  playProbability: number;
  percentOwned: number;
  percentChange: number;
  onTeamId: number; // 0 if FA/Waivers
  status: string; // ONTEAM | FREEAGENT | WAIVERS
  splits: PlayerStatSplits;
  // Populated by ValuationEngine
  blendedFPG: number;
  seasonFPG: number;
  last7FPG: number;
  last15FPG: number;
  projectedFPG: number;
  leagueScoringEdge: number; // custom FPG minus standard FPG
  trendDelta: number; // L15 - Season (or L7 - Season)
  zScoreTotal: number;
  zScoresByStat: Record<string, number>;
  vorp: number;
  rank: number;
  volatilityPct: number;
  consistencyTier: 'IRONMAN' | 'BALANCED' | 'BOOM_BUST';
}

export interface TeamRecord {
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  percentage: number;
}

export interface NormalizedTeam {
  /** Set when the next scoring period's roster differs from today's. */
  pendingMoves?: { added: NormalizedPlayer[]; dropped: NormalizedPlayer[] };
  id: number;
  abbrev: string;
  name: string;
  logo?: string;
  playoffSeed: number;
  standing: number;
  record: TeamRecord;
  acquisitionsUsedThisWeek: number;
  acquisitionsUsedSeason: number;
  remainingAcquisitionsThisWeek: number; // -1 if unlimited
  roster: NormalizedPlayer[];
}

export interface MatchupTeamSide {
  teamId: number;
  totalPoints: number;
  totalPointsLive: number;
  totalProjectedPointsLive: number;
  pointsByScoringPeriod: Record<number, number>;
  cumulativeStats: Record<string, { value: number; result?: string }>;
  wins: number;
  losses: number;
  ties: number;
}

export interface NormalizedMatchup {
  id: number;
  matchupPeriodId: number;
  winner: string;
  home?: MatchupTeamSide;
  away?: MatchupTeamSide;
}

export interface ProGame {
  id: number;
  scoringPeriodId: number;
  date: number; // epoch ms
  homeProTeamId: number;
  awayProTeamId: number;
  statsOfficial: boolean;
}

export interface NBALiveGame {
  id: string;
  date: string;
  shortName: string;
  statusState: 'pre' | 'in' | 'post';
  statusDetail: string;
  homeAbbrev: string;
  homeScore: string;
  awayAbbrev: string;
  awayScore: string;
  /** Remaining regulation/OT minutes (NBA: 48 pre / 0 post; NFL: 60 pre / 0 post). */
  minutesLeft?: number;
  /** Current quarter/period (1..4+ when in progress). */
  period?: number;
  /** Absolute score margin between home and away teams. */
  scoreDiff?: number;
}

export interface LeagueTransaction {
  id: string;
  date: number;
  type: 'ADD' | 'DROP' | 'TRADE' | 'WAIVER';
  teamId: number;
  teamName: string;
  addedPlayerNames: string[];
  droppedPlayerNames: string[];
}

export interface NormalizedLeagueData {
  leagueId: number;
  seasonId: number;
  capturedAt: string;
  source: 'live' | 'cache' | 'snapshot' | 'demo-9cat';
  currentMatchupPeriod: number;
  currentScoringPeriodId: number;
  settings: NormalizedSettings;
  teams: NormalizedTeam[];
  freeAgents: NormalizedPlayer[];
  schedule: NormalizedMatchup[];
  // proTeamId -> scoringPeriodId -> ProGame[]
  proSchedule: Record<number, Record<number, ProGame[]>>;
  // scoringPeriodId -> total NBA games that day
  nbaGamesPerDay: Record<number, number>;
  scoreboard: NBALiveGame[];
  transactions: LeagueTransaction[];
}

export interface RawEspnBundle {
  capturedAt: string;
  leagueId: number;
  seasonId: number;
  league: any;
  freeAgents: any;
  proSchedule: any;
  scoreboard: any;
  /** mRoster for the next scoring period, to pick up moves that have not taken effect yet. */
  upcomingRosters?: any;
}

// --- Analytics Engine Outputs ---

export interface SlotAssignment {
  slotId: number;
  slotLabel: string;
  player: NormalizedPlayer | null;
  hasGame: boolean;
  dailyValue: number;
}

export interface DailyLineupOptimization {
  scoringPeriodId: number;
  assignments: SlotAssignment[];
  benchedWithGame: NormalizedPlayer[];
  benchedNoGame: NormalizedPlayer[];
  totalProjectedValue: number;
  activeStartsCount: number;
  openSlotIds: number[];
  openSlotLabels: string[];
}

export type LineupAlertSeverity = 'CRITICAL' | 'OPPORTUNITY' | 'OPTIMIZE' | 'WATCH';

export interface LineupAlert {
  id: string;
  severity: LineupAlertSeverity;
  title: string;
  detail: string;
  impactValue?: number;
}

export interface LineupAuditResult {
  scoringPeriodId: number;
  actualStarters: SlotAssignment[];
  optimal: DailyLineupOptimization;
  actualProjectedValue: number;
  optimalProjectedValue: number;
  potentialGain: number;
  alerts: LineupAlert[];
  b2bPlayerIds: number[];
}

export type InjuryOverride = 'DEFAULT' | 'IN' | 'OUT';

export interface ScheduledRosterMove {
  id: string;
  effectiveSp: number;
  addPlayerId: number;
  dropPlayerId: number;
}

export interface LivePlayerSnapshot {
  id: number;
  isStarter: boolean;
  points: number;
  minutesPlayed: number;
  hasAnyStats: boolean;
  gameState: 'pre' | 'in' | 'post' | null;
  minutesLeft: number;
  scoreDiff: number;
}

export interface LiveMatchupContext {
  scoringPeriodId: number;
  myWeekTotal: number;
  oppWeekTotal: number;
  myPlayers: LivePlayerSnapshot[];
  oppPlayers: LivePlayerSnapshot[];
  games: NBALiveGame[];
}

export interface MatchupSimulationInput {
  teamId: number;
  puntStats?: string[];
  injuryOverrides?: Record<number, InjuryOverride>;
  whatIfAddPlayerIds?: number[];
  whatIfDropPlayerIds?: number[];
  scheduledMoves?: ScheduledRosterMove[];
  dailyLineupOverrides?: Record<number, Array<number | null>>;
  opponentExtraStreams?: number;
  opponentBenchPlayerIds?: number[];
  useMatchupFactors?: boolean;
  trials?: number;
  seed?: number;
  nowMs?: number;
  volatilityMultiplier?: number;
  /** Fresh live box-score & clock context from the Live tab (or live poll) to feed directly into Monte Carlo. */
  liveContext?: LiveMatchupContext | null;
}

export interface CategoryProjection {
  statId: string;
  abbrev: string;
  isReverse: boolean;
  isPercentage: boolean;
  isPunted: boolean;
  myCurrent: number;
  oppCurrent: number;
  myProjected: number;
  oppProjected: number;
  diff: number;
  winProb: number;
  classification: 'LOCKED_WIN' | 'BATTLEGROUND' | 'UPHILL';
}

export interface DailyProjectionPoint {
  scoringPeriodId: number;
  label: string;
  isAnchor?: boolean;
  nbaGamesCount: number;
  isOffNight: boolean;
  myStarts: number;
  oppStarts: number;
  myWastedBench: number;
  oppWastedBench: number;
  myDailyProj: number;
  oppDailyProj: number;
  myCumulativeProj: number;
  oppCumulativeProj: number;
}

export interface MarginHistogramBucket {
  bucketLabel: string;
  minMargin: number;
  maxMargin: number;
  count: number;
  pct: number;
  isWin: boolean;
}

export interface MatchupSimulationResult {
  matchupPeriodId: number;
  myTeamId: number;
  oppTeamId: number | null;
  oppTeamName: string;
  isBye: boolean;
  trials: number;
  volatilityMultiplier: number;
  winProb: number;
  tieProb: number;
  lossProb: number;
  myCurrentScore: number;
  oppCurrentScore: number;
  myTodayRemainingProj: number;
  oppTodayRemainingProj: number;
  myFutureDaysProj: number;
  oppFutureDaysProj: number;
  myProjectedScore: number;
  oppProjectedScore: number;
  myFloor: number;
  myMedian: number;
  myCeiling: number;
  oppFloor: number;
  oppMedian: number;
  oppCeiling: number;
  blowoutWinProb: number;
  closeGameProb: number;
  marginHistogram: MarginHistogramBucket[];
  myRemainingStarts: number;
  oppRemainingStarts: number;
  myWastedBenchGames: number;
  oppWastedBenchGames: number;
  categories: CategoryProjection[];
  battlegroundStatIds: string[];
  dailyTrajectory: DailyProjectionPoint[];
}

export interface SeasonSimTeamResult {
  teamId: number;
  teamName: string;
  abbrev: string;
  currentWins: number;
  currentLosses: number;
  avgFinalWins: number;
  avgFinalLosses: number;
  playoffProb: number;
  byeProb: number;
  finalsProb: number;
  champProb: number;
  avgSeed: number;
  rosterPower: number;
}

export interface SeasonSimulationResult {
  trials: number;
  teams: SeasonSimTeamResult[];
}

export interface OpenSlotDay {
  scoringPeriodId: number;
  label: string;
  nbaGamesCount: number;
  isOffNight: boolean;
  openSlotCount: number;
  openSlotLabels: string[];
  activeStarts: number;
}

export interface StreamerCandidate {
  player: NormalizedPlayer;
  totalRemainingGames: number;
  usableStartsAdded: number;
  extraStartsAdded: number;
  upgradeStartsCount: number;
  offNightGames: number;
  projectedWeeklyImpact: number; // exact delta in team projected FP or weighted Z
  edgeScore: number;
  gameScoringPeriods: number[];
  usableScoringPeriods: number[];
  gameDateLabels: string[];
  usableDateLabels: string[];
  reason: string;
}

export interface StreamChainPlan {
  label: string;
  addsUsed: number;
  players: StreamerCandidate[];
  dropCandidate: NormalizedPlayer | null;
  totalUsableStarts: number;
  totalExtraStarts: number;
  totalUpgradeStarts: number;
  totalProjectedImpact: number;
  projectedWinProbSwing: number;
}

export interface StreamingPlanResult {
  remainingAcquisitions: number;
  thisWeekDays: OpenSlotDay[];
  nextWeekDays: OpenSlotDay[];
  rankedFreeAgents: StreamerCandidate[];
  bestPlans: StreamChainPlan[];
  dropCandidates: Array<{
    player: NormalizedPlayer;
    remainingUsableStarts: number;
    dropScore: number;
    reason: string;
  }>;
}

export interface TradeEvaluationResult {
  myTeamId: number;
  partnerTeamId: number;
  myOutgoing: NormalizedPlayer[];
  myIncoming: NormalizedPlayer[];
  replacementPlayersAddedToMe: NormalizedPlayer[];
  replacementPlayersAddedToPartner: NormalizedPlayer[];
  netValueDelta: number; // positive = good for me
  netValueDeltaPct: number;
  seasonDelta: number;
  last15Delta: number;
  blendedDelta: number;
  verdict: 'STRONG_WIN' | 'SLIGHT_WIN' | 'FAIR' | 'SLIGHT_LOSS' | 'STRONG_LOSS';
  playoffGamesDelta: number;
  playoffWeekDeltas: Record<number, number>;
  positionalWarnings: string[];
  opponentAcceptanceScore: number; // 0..100
  opponentAcceptanceLabel: 'LIKELY' | 'POSSIBLE' | 'TOUGH' | 'UNLIKELY';
  matchupWinProbDelta?: number;
  playoffProbDelta?: number;
  byeProbDelta?: number;
  champProbDelta?: number;
  statDeltas: Array<{
    statId: string;
    abbrev: string;
    delta: number;
    isReverse: boolean;
  }>;
}

export interface ReverseTradePackage {
  partnerTeamId: number;
  partnerTeamName: string;
  targetPlayer: NormalizedPlayer;
  offerPlayers: NormalizedPlayer[];
  netValueDelta: number;
  opponentAcceptanceScore: number;
  rationale: string;
}

export interface SavedTradeScenario {
  id: string;
  name: string;
  savedAt: string;
  partnerTeamId: number;
  partnerTeamName: string;
  myOutgoingIds: number[];
  myIncomingIds: number[];
  customReplacementIds: number[];
  netValueDelta: number;
  verdict: TradeEvaluationResult['verdict'];
}

export interface TradeSuggestion {
  partnerTeamId: number;
  partnerTeamName: string;
  givePlayer: NormalizedPlayer;
  receivePlayer: NormalizedPlayer;
  myGain: number;
  partnerGain: number;
  rationale: string;
}

export interface BuyLowSellHighCandidate {
  player: NormalizedPlayer;
  teamId: number;
  teamName: string;
  signal: 'BUY_LOW' | 'SELL_HIGH';
  seasonValue: number;
  recentValue: number;
  delta: number;
  reason: string;
}

export interface TeamPowerRow {
  teamId: number;
  teamName: string;
  abbrev: string;
  overallScore: number;
  weeklyProjectedFPG: number;
  categoryZScores: Record<string, number>;
  rank: number;
}

export interface PlayoffTeamScheduleRow {
  proTeamId: number;
  abbrev: string;
  totalPlayoffGames: number;
  offNightPlayoffGames: number;
  b2bCount: number;
  gamesByWeek: Record<number, number>;
  grade: number; // 0..100
  tier: 'ELITE' | 'GOOD' | 'AVERAGE' | 'POOR';
}

export interface FantasyPlayoffReadinessRow {
  teamId: number;
  teamName: string;
  abbrev: string;
  totalRosterPlayoffGames: number;
  offNightRosterGames: number;
  avgGrade: number;
  rank: number;
}

export interface PlayoffScheduleReport {
  playoffWeeks: number[];
  upcomingWeeks: number[];
  nbaTeams: PlayoffTeamScheduleRow[];
  fantasyReadiness: FantasyPlayoffReadinessRow[];
  tradeForProTeams: string[];
  tradeAwayProTeams: string[];
}

export interface UserPreferences {
  /** Leave injured players out of waiver suggestions. On unless switched off. */
  hideInjured?: boolean;
  leagueId: number;
  seasonId: number;
  selectedTeamId: number;
  puntStats: string[];
  watchlistIds: number[];
  demoMode: 'none' | '9cat';
}
