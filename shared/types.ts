export type TeamCode = 'IND' | 'AUS';
export type InningsNumber = 1 | 2;
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type ExtraType = 'wide' | 'no-ball' | 'bye' | 'leg-bye';
export type DismissalKind = 'bowled' | 'caught' | 'lbw' | 'stumped' | 'run out';
export type TextSource = 'ai' | 'fallback';

export interface Dismissal {
  kind: DismissalKind;
  playerOut: string;
  fielder?: string;
}

export interface TeamInfo {
  code: TeamCode;
  name: string;
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string;
  onStrike: boolean;
}

export interface BowlerLine {
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface OverSummary {
  over: number;
  runs: number;
  wickets: number;
  bowler: string;
  balls: string[];
  complete: boolean;
}

export interface PartnershipLine {
  wicket: number;
  runs: number;
  balls: number;
  batters: [string, string];
}

export interface FallOfWicketLine {
  wicket: number;
  runs: number;
  overs: string;
  player: string;
}

export interface Extras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface InningsCard {
  number: InningsNumber;
  battingTeam: TeamInfo;
  bowlingTeam: TeamInfo;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: Extras;
  batters: BatterLine[];
  yetToBat: string[];
  bowlers: BowlerLine[];
  partnerships: PartnershipLine[];
  currentPartnership: PartnershipLine;
  fallOfWickets: FallOfWicketLine[];
  overHistory: OverSummary[];
  recentBalls: string[];
  target: number | null;
  runsRequired: number | null;
  ballsRemaining: number;
  requiredRunRate: number | null;
  striker: string;
  nonStriker: string;
  bowler: string;
  freeHit: boolean;
  isComplete: boolean;
}

export interface PredictionTarget {
  innings: InningsNumber;
  over: number;
}

export interface MatchResult {
  cycle: number;
  winner: TeamCode | null;
  text: string;
  scores: { team: TeamCode; runs: number; wickets: number; overs: string }[];
}

export interface MatchSnapshot {
  id: string;
  title: string;
  isSimulated: true;
  status: 'live' | 'innings_break' | 'completed';
  cycle: number;
  seq: number;
  teams: TeamInfo[];
  tossText: string;
  situation: string;
  currentInnings: InningsNumber;
  innings: InningsCard[];
  predictionTarget: PredictionTarget | null;
  result: MatchResult | null;
  previousResult: MatchResult | null;
  updatedAt: string;
}

export interface MatchListItem {
  id: string;
  title: string;
  isSimulated: true;
  status: MatchSnapshot['status'];
  teams: TeamInfo[];
  innings: InningsNumber;
  battingTeam: TeamCode;
  score: { runs: number; wickets: number };
  overs: string;
  target: number | null;
  seq: number;
  latestSeq: number;
  cycle: number;
  predictionTarget: PredictionTarget | null;
}

export interface BallEvent {
  type: 'ball';
  seq: number;
  matchId: string;
  cycle: number;
  innings: InningsNumber;
  over: number;
  ball: number;
  runs: number;
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  isWicket: boolean;
  isLegal: boolean;
  batsman: string;
  bowler: string;
  dismissal: Dismissal | null;
  score: number;
  wickets: number;
  commentary: string;
  commentarySource: TextSource;
  timestamp: string;
}

export interface CommentaryEvent {
  type: 'commentary';
  matchId: string;
  ballSeq: number;
  text: string;
  source: TextSource;
}

export interface ScoreUpdateEvent {
  type: 'score_update';
  matchId: string;
  ballSeq: number;
  match: MatchSnapshot;
}

export interface ChatMessageView {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface ChatEvent {
  type: 'chat';
  matchId: string;
  message: ChatMessageView;
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correct: number;
  predictions: number;
  accuracy: number;
}

export interface LeaderboardEvent {
  type: 'leaderboard';
  matchId: string;
  leaderboard: LeaderboardRow[];
}

export interface PredictionResultEvent {
  type: 'prediction_result';
  matchId: string;
  cycle: number;
  innings: InningsNumber;
  over: number;
  actualRuns: number | null;
  bucket: PredictionBucket | null;
  isVoid: boolean;
}

export interface InningsSummaryView {
  matchId: string;
  cycle: number;
  innings: InningsNumber;
  team: TeamCode;
  scoreText: string;
  summary: string;
  highlights: string[];
  source: TextSource;
}

export interface InningsEndEvent {
  type: 'innings_end';
  matchId: string;
  cycle: number;
  innings: InningsNumber;
  scoreText: string;
}

export interface InningsSummaryEvent {
  type: 'innings_summary';
  matchId: string;
  summary: InningsSummaryView;
}

export interface MatchEndEvent {
  type: 'match_end';
  matchId: string;
  result: MatchResult;
}

export interface MatchResetEvent {
  type: 'match_reset';
  matchId: string;
  cycle: number;
}

export type ServerEvent =
  | BallEvent
  | CommentaryEvent
  | ScoreUpdateEvent
  | ChatEvent
  | LeaderboardEvent
  | PredictionResultEvent
  | InningsEndEvent
  | InningsSummaryEvent
  | MatchEndEvent
  | MatchResetEvent;

export type PredictionStatus = 'pending' | 'accepted' | 'scored' | 'void';

export interface PredictionView {
  id: string;
  cycle: number;
  innings: InningsNumber;
  over: number;
  bucket: PredictionBucket;
  status: PredictionStatus;
  points: number | null;
  actualRuns: number | null;
}

export interface UserView {
  id: string;
  name: string;
  email: string;
  role: 'fan' | 'admin';
}
