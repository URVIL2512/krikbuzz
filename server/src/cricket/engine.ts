import type { ExtraType, InningsNumber, MatchResult, TeamCode } from '../../../shared/types.js';
import {
  BALLS_PER_INNINGS,
  BALLS_PER_OVER,
  formatOvers,
  MAX_BALLS_PER_BOWLER,
  MAX_WICKETS,
} from './rules.js';
import { otherTeam, TEAMS } from './teams.js';
import type {
  AppliedDelivery,
  BatterState,
  BowlerState,
  DeliveryRecord,
  InningsState,
  MatchState,
  Outcome,
  RandomSource,
} from './types.js';

function createBatter(player: number): BatterState {
  return { player, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: null };
}

function createBowler(player: number): BowlerState {
  return { player, legalBalls: 0, maidens: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0 };
}

export function selectBowler(innings: InningsState, random: RandomSource): number {
  const lastOver = innings.overs[innings.overs.length - 1];
  const ballsBowled = (player: number) =>
    innings.bowlers.find((bowler) => bowler.player === player)?.legalBalls ?? 0;

  const eligible = TEAMS[innings.bowlingTeam].bowlers
    .filter((player) => player !== lastOver?.bowler && ballsBowled(player) < MAX_BALLS_PER_BOWLER)
    .sort((a, b) => ballsBowled(a) - ballsBowled(b));

  if (eligible.length === 0) throw new Error('No eligible bowler available');
  const leastUsed = eligible.slice(0, 3);
  return leastUsed[Math.floor(random() * leastUsed.length)];
}

function startOver(innings: InningsState, random: RandomSource): void {
  innings.bowler = selectBowler(innings, random);
  if (!innings.bowlers.some((bowler) => bowler.player === innings.bowler)) {
    innings.bowlers.push(createBowler(innings.bowler));
  }
  innings.overs.push({
    over: innings.overs.length + 1,
    runs: 0,
    wickets: 0,
    bowler: innings.bowler,
    bowlerRuns: 0,
    balls: [],
    complete: false,
  });
}

function createInnings(
  number: InningsNumber,
  battingTeam: TeamCode,
  target: number | null,
  random: RandomSource,
): InningsState {
  const innings: InningsState = {
    number,
    battingTeam,
    bowlingTeam: otherTeam(battingTeam),
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    batters: [createBatter(0), createBatter(1)],
    bowlers: [],
    striker: 0,
    nonStriker: 1,
    bowler: 0,
    freeHit: false,
    partnerships: [{ runs: 0, balls: 0, batters: [0, 1] }],
    fallOfWickets: [],
    overs: [],
    recentBalls: [],
    target,
    isComplete: false,
  };
  startOver(innings, random);
  return innings;
}

export function createMatch(
  cycle: number,
  random: RandomSource,
  previousResult: MatchResult | null = null,
): MatchState {
  const tossWinner: TeamCode = random() < 0.5 ? 'IND' : 'AUS';
  const tossDecision = random() < 0.5 ? 'bat' : 'bowl';
  const battingFirst = tossDecision === 'bat' ? tossWinner : otherTeam(tossWinner);
  return {
    cycle,
    tossWinner,
    tossDecision,
    innings: [createInnings(1, battingFirst, null, random)],
    result: null,
    previousResult,
  };
}

export function currentInnings(state: MatchState): InningsState {
  return state.innings[state.innings.length - 1];
}

export function prepareNextDelivery(state: MatchState, random: RandomSource): MatchState {
  if (state.result) return createMatch(state.cycle + 1, random, state.result);
  const innings = currentInnings(state);
  if (!innings.isComplete) return state;
  const next = structuredClone(state);
  next.innings.push(createInnings(2, innings.bowlingTeam, innings.runs + 1, random));
  return next;
}

interface DeliveryScore {
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  runsRun: number;
  isLegal: boolean;
  symbol: string;
}

function scoreOutcome(outcome: Outcome): DeliveryScore {
  const base = { batRuns: 0, extraRuns: 0, extraType: null, runsRun: 0, isLegal: true };
  switch (outcome.kind) {
    case 'runs':
      return { ...base, batRuns: outcome.runs, runsRun: outcome.runs, symbol: String(outcome.runs) };
    case 'wide':
      return {
        ...base,
        extraRuns: 1 + outcome.extraRuns,
        extraType: 'wide',
        runsRun: outcome.extraRuns,
        isLegal: false,
        symbol: outcome.extraRuns ? `Wd+${outcome.extraRuns}` : 'Wd',
      };
    case 'no-ball':
      return {
        ...base,
        batRuns: outcome.batRuns,
        extraRuns: 1,
        extraType: 'no-ball',
        runsRun: outcome.batRuns,
        isLegal: false,
        symbol: outcome.batRuns ? `Nb+${outcome.batRuns}` : 'Nb',
      };
    case 'bye':
    case 'leg-bye':
      return {
        ...base,
        extraRuns: outcome.runs,
        extraType: outcome.kind,
        runsRun: outcome.runs,
        symbol: `${outcome.runs}${outcome.kind === 'bye' ? 'b' : 'lb'}`,
      };
    case 'wicket':
      return { ...base, symbol: 'W' };
  }
}

function addExtras(innings: InningsState, score: DeliveryScore): void {
  if (score.extraType === 'wide') innings.extras.wides += score.extraRuns;
  if (score.extraType === 'no-ball') innings.extras.noBalls += score.extraRuns;
  if (score.extraType === 'bye') innings.extras.byes += score.extraRuns;
  if (score.extraType === 'leg-bye') innings.extras.legByes += score.extraRuns;
}

function updateBatter(innings: InningsState, score: DeliveryScore): void {
  const batter = innings.batters.find((entry) => entry.player === innings.striker)!;
  batter.runs += score.batRuns;
  if (score.extraType !== 'wide') batter.balls += 1;
  if (score.batRuns === 4) batter.fours += 1;
  if (score.batRuns === 6) batter.sixes += 1;
}

function updateBowler(innings: InningsState, score: DeliveryScore): void {
  const bowler = innings.bowlers.find((entry) => entry.player === innings.bowler)!;
  const isChargedToBowler = score.extraType !== 'bye' && score.extraType !== 'leg-bye';
  const conceded = isChargedToBowler ? score.batRuns + score.extraRuns : 0;
  bowler.runs += conceded;
  innings.overs[innings.overs.length - 1].bowlerRuns += conceded;
  if (score.isLegal) bowler.legalBalls += 1;
  if (score.extraType === 'wide') bowler.wides += 1;
  if (score.extraType === 'no-ball') bowler.noBalls += 1;
}

function swapStrike(innings: InningsState): void {
  [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
}

function applyWicket(
  innings: InningsState,
  outcome: Extract<Outcome, { kind: 'wicket' }>,
): DeliveryRecord['dismissal'] {
  if (innings.freeHit && outcome.dismissal !== 'run out') {
    throw new Error('Only a run out is allowed on a free hit');
  }
  const outPlayer = outcome.nonStrikerOut ? innings.nonStriker : innings.striker;
  const batter = innings.batters.find((entry) => entry.player === outPlayer)!;
  batter.isOut = true;
  batter.dismissal = { kind: outcome.dismissal, bowler: innings.bowler };
  if (outcome.fielder !== undefined) batter.dismissal.fielder = outcome.fielder;

  innings.wickets += 1;
  innings.overs[innings.overs.length - 1].wickets += 1;
  innings.fallOfWickets.push({
    runs: innings.runs,
    legalBalls: innings.legalBalls,
    player: outPlayer,
  });
  if (outcome.dismissal !== 'run out') {
    innings.bowlers.find((entry) => entry.player === innings.bowler)!.wickets += 1;
  }

  if (innings.wickets < MAX_WICKETS) {
    const newBatter = innings.batters.length;
    innings.batters.push(createBatter(newBatter));
    if (outcome.nonStrikerOut) innings.nonStriker = newBatter;
    else innings.striker = newBatter;
    innings.partnerships.push({
      runs: 0,
      balls: 0,
      batters: [innings.striker, innings.nonStriker],
    });
  }

  const dismissal: DeliveryRecord['dismissal'] = { kind: outcome.dismissal, player: outPlayer };
  if (outcome.fielder !== undefined) dismissal.fielder = outcome.fielder;
  return dismissal;
}

function finishOver(innings: InningsState): { over: number; runs: number } {
  const over = innings.overs[innings.overs.length - 1];
  over.complete = true;
  if (over.bowlerRuns === 0) {
    innings.bowlers.find((entry) => entry.player === innings.bowler)!.maidens += 1;
  }
  swapStrike(innings);
  return { over: over.over, runs: over.runs };
}

function calculateResult(state: MatchState): MatchResult {
  const [first, second] = state.innings;
  const scores = state.innings.map((innings) => ({
    team: innings.battingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
  }));
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

  if (second.runs > first.runs) {
    const winner = second.battingTeam;
    const margin = plural(MAX_WICKETS - second.wickets, 'wicket');
    return { cycle: state.cycle, winner, text: `${TEAMS[winner].name} won by ${margin}`, scores };
  }
  if (first.runs > second.runs) {
    const winner = first.battingTeam;
    const margin = plural(first.runs - second.runs, 'run');
    return { cycle: state.cycle, winner, text: `${TEAMS[winner].name} won by ${margin}`, scores };
  }
  return { cycle: state.cycle, winner: null, text: 'Match tied', scores };
}

export function applyDelivery(
  previous: MatchState,
  outcome: Outcome,
  random: RandomSource,
): AppliedDelivery {
  const state = structuredClone(previous);
  const innings = currentInnings(state);
  if (innings.isComplete || state.result) throw new Error('The innings is already complete');

  const score = scoreOutcome(outcome);
  const totalRuns = score.batRuns + score.extraRuns;
  const over = innings.overs[innings.overs.length - 1];
  const partnership = innings.partnerships[innings.partnerships.length - 1];
  const ballNumber = (innings.legalBalls % BALLS_PER_OVER) + 1;
  const batter = innings.striker;

  innings.runs += totalRuns;
  if (score.isLegal) innings.legalBalls += 1;
  over.runs += totalRuns;
  over.balls.push(score.symbol);
  partnership.runs += totalRuns;
  if (score.isLegal) partnership.balls += 1;

  addExtras(innings, score);
  updateBatter(innings, score);
  updateBowler(innings, score);
  if (score.isLegal) innings.recentBalls = [...innings.recentBalls, score.symbol].slice(-6);

  const dismissal = outcome.kind === 'wicket' ? applyWicket(innings, outcome) : null;
  if (score.runsRun % 2 === 1) swapStrike(innings);

  if (score.extraType === 'no-ball') innings.freeHit = true;
  else if (score.isLegal) innings.freeHit = false;

  const isOverComplete = score.isLegal && innings.legalBalls % BALLS_PER_OVER === 0;
  const completedOver = isOverComplete ? finishOver(innings) : null;
  const isTargetReached = innings.target !== null && innings.runs >= innings.target;
  innings.isComplete =
    isTargetReached || innings.wickets === MAX_WICKETS || innings.legalBalls === BALLS_PER_INNINGS;

  if (isOverComplete && !innings.isComplete) startOver(innings, random);
  if (innings.isComplete && innings.number === 2) state.result = calculateResult(state);

  return {
    state,
    delivery: {
      cycle: state.cycle,
      innings: innings.number,
      over: over.over,
      ball: ballNumber,
      runs: totalRuns,
      batRuns: score.batRuns,
      extraRuns: score.extraRuns,
      extraType: score.extraType,
      isWicket: dismissal !== null,
      isLegal: score.isLegal,
      batter,
      bowler: over.bowler,
      battingTeam: innings.battingTeam,
      dismissal,
      score: innings.runs,
      wickets: innings.wickets,
    },
    completedOver,
    inningsEnded: innings.isComplete,
    matchEnded: state.result !== null,
  };
}
