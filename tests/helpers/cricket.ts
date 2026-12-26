import { applyDelivery, createMatch, prepareNextDelivery } from '../../backend/src/cricket/engine.js';
import type { AppliedDelivery, MatchState, Outcome } from '../../backend/src/cricket/types.js';

export const fixedRandom = () => 0;

export const dot: Outcome = { kind: 'runs', runs: 0 };
export const single: Outcome = { kind: 'runs', runs: 1 };
export const four: Outcome = { kind: 'runs', runs: 4 };
export const six: Outcome = { kind: 'runs', runs: 6 };
export const wide: Outcome = { kind: 'wide', extraRuns: 0 };
export const noBall: Outcome = { kind: 'no-ball', batRuns: 0 };
export const bowled: Outcome = { kind: 'wicket', dismissal: 'bowled' };

export function seededRandom(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

export function playAll(state: MatchState, outcomes: Outcome[]): AppliedDelivery {
  let applied: AppliedDelivery | undefined;
  for (const outcome of outcomes) {
    applied = applyDelivery(prepareNextDelivery(applied?.state ?? state, fixedRandom), outcome, fixedRandom);
  }
  return applied!;
}

export function repeat(outcome: Outcome, count: number): Outcome[] {
  return Array.from({ length: count }, () => outcome);
}

export function newMatch(cycle = 1): MatchState {
  return createMatch(cycle, fixedRandom);
}

export function chaseAfter(firstInnings: Outcome[]): MatchState {
  return prepareNextDelivery(playAll(newMatch(), firstInnings).state, fixedRandom);
}
