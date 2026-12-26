import type { PredictionBucket } from '../../../shared/types.js';

export const BALLS_PER_OVER = 6;
export const OVERS_PER_INNINGS = 20;
export const BALLS_PER_INNINGS = BALLS_PER_OVER * OVERS_PER_INNINGS;
export const MAX_WICKETS = 10;
export const MAX_BALLS_PER_BOWLER = 4 * BALLS_PER_OVER;

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

export function runRate(runs: number, legalBalls: number): number {
  return legalBalls === 0 ? 0 : round2((runs * BALLS_PER_OVER) / legalBalls);
}

export function requiredRunRate(runsRequired: number, ballsRemaining: number): number | null {
  return ballsRemaining === 0 ? null : round2((runsRequired * BALLS_PER_OVER) / ballsRemaining);
}

export function strikeRate(runs: number, balls: number): number {
  return balls === 0 ? 0 : round2((runs * 100) / balls);
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function pointsForPrediction(predicted: PredictionBucket, actualRuns: number): number {
  const distance = Math.abs(
    PREDICTION_BUCKETS.indexOf(predicted) - PREDICTION_BUCKETS.indexOf(bucketForRuns(actualRuns)),
  );
  if (distance === 0) return 10;
  return distance === 1 ? 3 : 0;
}
