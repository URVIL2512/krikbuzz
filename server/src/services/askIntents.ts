import type {
  BallEvent,
  BatterLine,
  BowlerLine,
  InningsCard,
  InningsNumber,
  MatchSnapshot,
  TeamCode,
} from '../../../shared/types.js';
import { TEAMS } from '../cricket/teams.js';

export const INTENTS = [
  'top_scorer',
  'current_score',
  'current_batters',
  'current_bowler',
  'wickets_fallen',
  'last_wicket',
  'fall_of_wickets',
  'run_rate',
  'required_run_rate',
  'runs_required',
  'target',
  'most_sixes',
  'most_fours',
  'total_sixes',
  'total_fours',
  'best_economy',
  'top_wicket_taker',
  'over_runs',
  'last_over_runs',
  'last_six_balls',
  'partnership',
  'batting_team',
  'bowling_team',
  'extras',
  'player_batting',
  'player_bowling',
  'innings_summary',
  'match_result',
  'toss',
  'prediction_rules',
  'unsupported',
] as const;

export type Intent = (typeof INTENTS)[number];

export interface MatchQuery {
  intent: Intent;
  player: string | null;
  team: TeamCode | null;
  innings: InningsNumber | null;
  over: number | null;
}

export interface AnswerContext {
  match: MatchSnapshot;
  lastBalls: BallEvent[];
  query: MatchQuery;
}

export const UNSUPPORTED_ANSWER =
  'I can only answer questions supported by the available match data.';

const plural = (count: number, word: string, many = `${word}s`) =>
  `${count} ${count === 1 ? word : many}`;

function selectedInnings({ match, query }: AnswerContext): InningsCard[] {
  return match.innings.filter(
    (innings) =>
      (query.innings === null || innings.number === query.innings) &&
      (query.team === null || innings.battingTeam.code === query.team),
  );
}

function currentInnings(match: MatchSnapshot): InningsCard {
  return match.innings[match.innings.length - 1];
}

function inningsInFocus(context: AnswerContext): InningsCard | undefined {
  const { query, match } = context;
  if (query.innings === null && query.team === null) return currentInnings(match);
  return selectedInnings(context)[0];
}

const NOT_STARTED = 'That innings has not started yet in this match, so there is no data for it.';

function scoreText(innings: InningsCard): string {
  return `${innings.battingTeam.name} are ${innings.runs}/${innings.wickets} after ${innings.overs} overs`;
}

function leaders<T>(items: T[], value: (item: T) => number): T[] {
  const best = Math.max(...items.map(value));
  return items.filter((item) => value(item) === best);
}

function names(items: { name: string }[]): string {
  return items.map((item) => item.name).join(' and ');
}

function allBatters(context: AnswerContext): BatterLine[] {
  return selectedInnings(context).flatMap((innings) => innings.batters);
}

function allBowlers(context: AnswerContext): BowlerLine[] {
  const { match, query } = context;
  return match.innings
    .filter(
      (innings) =>
        (query.innings === null || innings.number === query.innings) &&
        (query.team === null || innings.bowlingTeam.code === query.team),
    )
    .flatMap((innings) => innings.bowlers);
}

function mostHits(context: AnswerContext, field: 'fours' | 'sixes'): string {
  const batters = allBatters(context);
  if (batters.length === 0) return NOT_STARTED;
  const best = leaders(batters, (batter) => batter[field]);
  const count = best[0][field];
  const word = field === 'fours' ? 'four' : 'six';
  if (count === 0) return `No ${field} have been hit yet in this match.`;
  const verb = best.length === 1 ? 'has' : 'have each';
  return `${names(best)} ${verb} hit the most ${field}: ${plural(count, word, field)}.`;
}

function totalHits(context: AnswerContext, field: 'fours' | 'sixes'): string {
  const innings = selectedInnings(context);
  if (innings.length === 0) return NOT_STARTED;
  const count = innings
    .flatMap((card) => card.batters)
    .reduce((total, batter) => total + batter[field], 0);
  const scope =
    innings.length === 1 ? `by ${innings[0].battingTeam.name}` : 'across both innings';
  const word = field === 'fours' ? 'four' : 'six';
  return `${plural(count, word, field)} ${count === 1 ? 'has' : 'have'} been hit ${scope}.`;
}

function describeBatter(batter: BatterLine): string {
  const state = batter.isOut ? `out, ${batter.dismissalText}` : 'not out';
  return `${batter.name} has ${plural(batter.runs, 'run')} from ${plural(batter.balls, 'ball')} with ${plural(batter.fours, 'four')} and ${plural(batter.sixes, 'six', 'sixes')} (${state}).`;
}

function describeBowler(bowler: BowlerLine): string {
  return `${bowler.name} has ${plural(bowler.wickets, 'wicket')} for ${plural(bowler.runs, 'run')} in ${bowler.overs} overs, economy ${bowler.economy.toFixed(2)}.`;
}

function findPlayer(query: MatchQuery): string | null {
  const wanted = query.player?.trim().toLowerCase();
  if (!wanted) return null;
  const everyone = [...TEAMS.IND.players, ...TEAMS.AUS.players];
  return (
    everyone.find((name) => name.toLowerCase() === wanted) ??
    everyone.find((name) => name.toLowerCase().split(' ').includes(wanted.split(' ').at(-1)!)) ??
    null
  );
}

function chase(context: AnswerContext, describe: (innings: InningsCard) => string): string {
  const { match } = context;
  const innings = currentInnings(match);
  if (innings.target === null) {
    return innings.isComplete
      ? `The chase has not started yet. The target will be ${innings.runs + 1}.`
      : `There is no target yet because ${innings.battingTeam.name} are still batting in the first innings.`;
  }
  if (match.result) return `The chase is over. ${match.result.text}.`;
  return describe(innings);
}

export const ANSWERS: Record<Intent, (context: AnswerContext) => string> = {
  top_scorer: (context) => {
    const batters = allBatters(context);
    if (batters.length === 0) return NOT_STARTED;
    const best = leaders(batters, (batter) => batter.runs);
    if (best[0].runs === 0) return 'No batter has scored a run yet in this match.';
    if (best.length > 1) {
      return `${names(best)} are the joint top scorers with ${plural(best[0].runs, 'run')} each.`;
    }
    return `${best[0].name} is the top scorer with ${plural(best[0].runs, 'run')} from ${plural(best[0].balls, 'ball')}.`;
  },
  current_score: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    return `${scoreText(innings)}. ${context.match.situation}.`;
  },
  current_batters: ({ match }) => {
    const innings = currentInnings(match);
    if (innings.isComplete) return `Nobody is batting right now. ${match.situation}.`;
    const batters = [innings.striker, innings.nonStriker].map(
      (name) => innings.batters.find((batter) => batter.name === name)!,
    );
    const [striker, nonStriker] = batters.map(
      (batter) => `${batter.name} (${batter.runs} from ${plural(batter.balls, 'ball')})`,
    );
    return `${striker} is on strike with ${nonStriker} at the other end.`;
  },
  current_bowler: ({ match }) => {
    const innings = currentInnings(match);
    if (innings.isComplete) return `Nobody is bowling right now. ${match.situation}.`;
    const bowler = innings.bowlers.find((entry) => entry.name === innings.bowler)!;
    return `${describeBowler(bowler)} This is the current bowler.`;
  },
  wickets_fallen: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    return `${innings.battingTeam.name} have lost ${plural(innings.wickets, 'wicket')} in ${innings.overs} overs.`;
  },
  last_wicket: ({ match }) => {
    const innings = [...match.innings].reverse().find((card) => card.fallOfWickets.length > 0);
    if (!innings) return 'No wicket has fallen yet in this match.';
    const last = innings.fallOfWickets[innings.fallOfWickets.length - 1];
    const batter = innings.batters.find((entry) => entry.name === last.player)!;
    return `The last wicket was ${last.player} for ${batter.runs}, ${batter.dismissalText}, at ${last.runs}/${last.wicket} after ${last.overs} overs.`;
  },
  fall_of_wickets: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    if (innings.fallOfWickets.length === 0) {
      return `${innings.battingTeam.name} have not lost a wicket.`;
    }
    const wickets = innings.fallOfWickets.map(
      (fall) => `${fall.runs}/${fall.wicket} (${fall.player}, ${fall.overs} overs)`,
    );
    return `Fall of wickets for ${innings.battingTeam.name}: ${wickets.join(', ')}.`;
  },
  run_rate: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    return `${innings.battingTeam.name} are scoring at ${innings.runRate.toFixed(2)} runs per over.`;
  },
  required_run_rate: (context) =>
    chase(context, (innings) =>
      innings.requiredRunRate === null
        ? 'There are no balls remaining in the chase.'
        : `The required run rate is ${innings.requiredRunRate.toFixed(2)} runs per over. ${innings.battingTeam.name} need ${innings.runsRequired} from ${plural(innings.ballsRemaining, 'ball')}.`,
    ),
  runs_required: (context) =>
    chase(
      context,
      (innings) =>
        `${innings.battingTeam.name} need ${plural(innings.runsRequired!, 'run')} from ${plural(innings.ballsRemaining, 'ball')}.`,
    ),
  target: (context) =>
    chase(
      context,
      (innings) => `The target is ${innings.target}. ${scoreText(innings)}.`,
    ),
  most_sixes: (context) => mostHits(context, 'sixes'),
  most_fours: (context) => mostHits(context, 'fours'),
  total_sixes: (context) => totalHits(context, 'sixes'),
  total_fours: (context) => totalHits(context, 'fours'),
  best_economy: (context) => {
    const bowlers = allBowlers(context).filter((bowler) => Number.parseInt(bowler.overs, 10) >= 1);
    if (bowlers.length === 0) return 'No bowler has completed an over yet.';
    const best = [...bowlers].sort((a, b) => a.economy - b.economy)[0];
    return `${best.name} is the most economical bowler, conceding ${best.economy.toFixed(2)} runs per over (${best.runs} runs in ${best.overs} overs). Only bowlers with at least one over are counted.`;
  },
  top_wicket_taker: (context) => {
    const bowlers = allBowlers(context);
    if (bowlers.length === 0) return NOT_STARTED;
    const best = leaders(bowlers, (bowler) => bowler.wickets);
    if (best[0].wickets === 0) return 'No bowler has taken a wicket yet.';
    if (best.length > 1) {
      return `${names(best)} lead the bowling with ${plural(best[0].wickets, 'wicket')} each.`;
    }
    return describeBowler(best[0]);
  },
  over_runs: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    const over = innings.overHistory.find((entry) => entry.over === context.query.over);
    if (!over) return 'That over has not been bowled in this innings, so there is no data for it.';
    const progress = over.complete ? '' : ' so far';
    return `Over ${over.over} by ${over.bowler} went for ${plural(over.runs, 'run')}${progress}: ${over.balls.join(', ')}.`;
  },
  last_over_runs: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    const over = innings.overHistory.filter((entry) => entry.complete).at(-1);
    if (!over) return 'No over has been completed in this innings yet.';
    return `The last completed over (over ${over.over}, ${over.bowler}) went for ${plural(over.runs, 'run')}: ${over.balls.join(', ')}.`;
  },
  last_six_balls: ({ lastBalls }) => {
    if (lastBalls.length === 0) return 'No deliveries have been bowled yet.';
    const events = lastBalls.map((ball) => {
      const label = `${ball.over - 1}.${ball.ball}`;
      if (ball.dismissal) return `${label} wicket (${ball.dismissal.playerOut}, ${ball.dismissal.kind})`;
      if (ball.extraType) return `${label} ${ball.extraType}, ${plural(ball.runs, 'run')}`;
      return `${label} ${ball.batsman}, ${plural(ball.runs, 'run')}`;
    });
    return `The last ${plural(lastBalls.length, 'delivery', 'deliveries')}: ${events.join('; ')}.`;
  },
  partnership: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    const { batters, runs, balls } = innings.currentPartnership;
    return `${batters.join(' and ')} have added ${plural(runs, 'run')} from ${plural(balls, 'ball')} for wicket ${innings.currentPartnership.wicket}.`;
  },
  batting_team: ({ match }) => {
    const innings = currentInnings(match);
    if (innings.isComplete) return `No team is batting right now. ${match.situation}.`;
    return `${innings.battingTeam.name} are batting. ${scoreText(innings)}.`;
  },
  bowling_team: ({ match }) => {
    const innings = currentInnings(match);
    if (innings.isComplete) return `No team is bowling right now. ${match.situation}.`;
    return `${innings.bowlingTeam.name} are bowling.`;
  },
  extras: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    const { total, wides, noBalls, byes, legByes } = innings.extras;
    return `${innings.battingTeam.name} have received ${plural(total, 'extra')}: ${wides} from wides, ${noBalls} from no-balls, ${byes} byes and ${legByes} leg byes.`;
  },
  player_batting: ({ match, query }) => {
    const name = findPlayer(query);
    if (!name) return 'I could not find that player in the two teams of this simulated match.';
    const batter = match.innings.flatMap((card) => card.batters).find((line) => line.name === name);
    return batter ? describeBatter(batter) : `${name} has not batted yet in this match.`;
  },
  player_bowling: ({ match, query }) => {
    const name = findPlayer(query);
    if (!name) return 'I could not find that player in the two teams of this simulated match.';
    const bowler = match.innings.flatMap((card) => card.bowlers).find((line) => line.name === name);
    return bowler ? describeBowler(bowler) : `${name} has not bowled yet in this match.`;
  },
  innings_summary: (context) => {
    const innings = inningsInFocus(context);
    if (!innings) return NOT_STARTED;
    const batter = leaders(innings.batters, (line) => line.runs)[0];
    const bowler = leaders(innings.bowlers, (line) => line.wickets)[0];
    const chasing = innings.target === null ? '' : ` chasing ${innings.target}`;
    return [
      `${scoreText(innings)}${chasing}, a run rate of ${innings.runRate.toFixed(2)}.`,
      `${batter.name} leads the batting with ${batter.runs} from ${plural(batter.balls, 'ball')}.`,
      `${bowler.name} has the best bowling figures with ${bowler.wickets}/${bowler.runs}.`,
    ].join(' ');
  },
  match_result: ({ match }) =>
    match.result
      ? `${match.result.text}.`
      : `The match is still in progress, so there is no result yet. ${match.situation}.`,
  toss: ({ match }) => `${match.tossText}.`,
  prediction_rules: () =>
    'Predict the runs in the next over before its first delivery. The correct range earns 10 points, a neighbouring range earns 3 and any other range earns 0.',
  unsupported: () => UNSUPPORTED_ANSWER,
};
