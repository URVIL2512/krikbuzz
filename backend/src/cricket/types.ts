import type {
  DismissalKind,
  ExtraType,
  InningsNumber,
  MatchResult,
  OverSummary,
  TeamCode,
} from '../../../shared/types.js';

export type Outcome =
  | { kind: 'runs'; runs: 0 | 1 | 2 | 3 | 4 | 6 }
  | { kind: 'wide'; extraRuns: number }
  | { kind: 'no-ball'; batRuns: number }
  | { kind: 'bye' | 'leg-bye'; runs: number }
  | { kind: 'wicket'; dismissal: DismissalKind; nonStrikerOut?: boolean; fielder?: number };

export interface BatterState {
  player: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissal: { kind: DismissalKind; bowler: number; fielder?: number } | null;
}

export interface BowlerState {
  player: number;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface PartnershipState {
  runs: number;
  balls: number;
  batters: [number, number];
}

export interface OverState extends Omit<OverSummary, 'bowler'> {
  bowler: number;
  bowlerRuns: number;
}

export interface InningsState {
  number: InningsNumber;
  battingTeam: TeamCode;
  bowlingTeam: TeamCode;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: { wides: number; noBalls: number; byes: number; legByes: number };
  batters: BatterState[];
  bowlers: BowlerState[];
  striker: number;
  nonStriker: number;
  bowler: number;
  freeHit: boolean;
  partnerships: PartnershipState[];
  fallOfWickets: { runs: number; legalBalls: number; player: number }[];
  overs: OverState[];
  recentBalls: string[];
  target: number | null;
  isComplete: boolean;
}

export interface MatchState {
  cycle: number;
  tossWinner: TeamCode;
  tossDecision: 'bat' | 'bowl';
  innings: InningsState[];
  result: MatchResult | null;
  previousResult: MatchResult | null;
}

export interface DeliveryRecord {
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
  batter: number;
  bowler: number;
  battingTeam: TeamCode;
  dismissal: { kind: DismissalKind; player: number; fielder?: number } | null;
  score: number;
  wickets: number;
}

export interface AppliedDelivery {
  state: MatchState;
  delivery: DeliveryRecord;
  completedOver: { over: number; runs: number } | null;
  inningsEnded: boolean;
  matchEnded: boolean;
}

export type RandomSource = () => number;
