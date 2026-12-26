import type { BallEvent } from '../../../shared/types.js';

type BallFacts = Pick<
  BallEvent,
  'batsman' | 'bowler' | 'runs' | 'batRuns' | 'extraRuns' | 'extraType' | 'dismissal'
>;

const plural = (count: number) => `${count} run${count === 1 ? '' : 's'}`;

export function describeDelivery(ball: BallFacts): string {
  const prefix = `${ball.bowler} to ${ball.batsman}`;
  if (ball.dismissal) return `${prefix}, wicket: ${ball.dismissal.playerOut}, ${ball.dismissal.kind}.`;
  if (ball.extraType === 'wide') return `${prefix}, wide, ${plural(ball.runs)} added.`;
  if (ball.extraType === 'no-ball') return `${prefix}, no-ball, ${plural(ball.runs)} added.`;
  if (ball.extraType === 'bye') return `${prefix}, ${plural(ball.extraRuns)} in byes.`;
  if (ball.extraType === 'leg-bye') return `${prefix}, ${plural(ball.extraRuns)} in leg byes.`;
  if (ball.batRuns === 0) return `${prefix}, no run.`;
  if (ball.batRuns === 4) return `${prefix}, four runs.`;
  if (ball.batRuns === 6) return `${prefix}, six runs.`;
  return `${prefix}, ${plural(ball.batRuns)}.`;
}
