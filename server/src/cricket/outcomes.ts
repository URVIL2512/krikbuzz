import type { DismissalKind } from '../../../shared/types.js';
import { BALLS_PER_OVER } from './rules.js';
import { TEAMS } from './teams.js';
import type { InningsState, Outcome, RandomSource } from './types.js';

export function pickWeighted<T>(options: [T, number][], random: RandomSource): T {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let remaining = random() * total;
  for (const [value, weight] of options) {
    remaining -= weight;
    if (remaining < 0) return value;
  }
  return options[options.length - 1][0];
}

function randomFielder(innings: InningsState, random: RandomSource): number {
  const candidates = TEAMS[innings.bowlingTeam].players
    .map((_, index) => index)
    .filter((index) => index !== innings.bowler);
  return candidates[Math.floor(random() * candidates.length)];
}

function createWicket(innings: InningsState, random: RandomSource): Outcome {
  if (innings.freeHit) {
    return {
      kind: 'wicket',
      dismissal: 'run out',
      nonStrikerOut: random() < 0.4,
      fielder: randomFielder(innings, random),
    };
  }
  const dismissal = pickWeighted<DismissalKind>(
    [
      ['caught', 58],
      ['bowled', 20],
      ['lbw', 11],
      ['run out', 7],
      ['stumped', 4],
    ],
    random,
  );
  if (dismissal === 'caught') return { kind: 'wicket', dismissal, fielder: randomFielder(innings, random) };
  if (dismissal === 'stumped') {
    return { kind: 'wicket', dismissal, fielder: TEAMS[innings.bowlingTeam].keeper };
  }
  if (dismissal === 'run out') {
    return {
      kind: 'wicket',
      dismissal,
      nonStrikerOut: random() < 0.4,
      fielder: randomFielder(innings, random),
    };
  }
  return { kind: 'wicket', dismissal };
}

export function generateOutcome(innings: InningsState, random: RandomSource): Outcome {
  const isDeathOver = innings.legalBalls >= 16 * BALLS_PER_OVER;
  const isTailender = innings.striker >= 7;
  const wicketWeight = innings.freeHit ? 0.5 : isTailender ? 9 : isDeathOver ? 6.5 : 4.4;

  const kind = pickWeighted(
    [
      ['dot', isDeathOver ? 27 : 34],
      ['single', 36],
      ['two', 8],
      ['three', 0.6],
      ['four', isTailender ? 7 : 11],
      ['six', isTailender ? 2.5 : isDeathOver ? 8 : 4.5],
      ['wicket', wicketWeight],
      ['wide', 3],
      ['no-ball', 0.8],
      ['bye', 0.5],
      ['leg-bye', 1.2],
    ] as [string, number][],
    random,
  );

  switch (kind) {
    case 'single':
      return { kind: 'runs', runs: 1 };
    case 'two':
      return { kind: 'runs', runs: 2 };
    case 'three':
      return { kind: 'runs', runs: 3 };
    case 'four':
      return { kind: 'runs', runs: 4 };
    case 'six':
      return { kind: 'runs', runs: 6 };
    case 'wicket':
      return createWicket(innings, random);
    case 'wide':
      return { kind: 'wide', extraRuns: pickWeighted([[0, 88], [1, 8], [4, 4]], random) };
    case 'no-ball':
      return { kind: 'no-ball', batRuns: pickWeighted([[0, 45], [1, 30], [2, 5], [4, 14], [6, 6]], random) };
    case 'bye':
      return { kind: 'bye', runs: pickWeighted([[1, 80], [2, 12], [4, 8]], random) };
    case 'leg-bye':
      return { kind: 'leg-bye', runs: pickWeighted([[1, 85], [2, 9], [4, 6]], random) };
    default:
      return { kind: 'runs', runs: 0 };
  }
}
