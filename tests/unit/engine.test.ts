import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  createMatch,
  currentInnings,
  prepareNextDelivery,
} from '../../backend/src/cricket/engine.js';
import { generateOutcome } from '../../backend/src/cricket/outcomes.js';
import { getPredictionTarget, toInningsCard } from '../../backend/src/cricket/snapshot.js';
import {
  bowled,
  chaseAfter,
  dot,
  fixedRandom,
  four,
  newMatch,
  noBall,
  playAll,
  repeat,
  seededRandom,
  single,
  six,
  wide,
} from '../helpers/cricket.js';

const inningsAfter = (...args: Parameters<typeof playAll>) => currentInnings(playAll(...args).state);

describe('delivery scoring', () => {
  it('counts a dot ball as a legal delivery without runs', () => {
    const innings = inningsAfter(newMatch(), [dot]);
    expect(innings).toMatchObject({ runs: 0, legalBalls: 1, striker: 0 });
    expect(innings.batters[0].balls).toBe(1);
  });

  it('rotates the strike after a single', () => {
    const innings = inningsAfter(newMatch(), [single]);
    expect(innings).toMatchObject({ runs: 1, striker: 1, nonStriker: 0 });
    expect(innings.batters[0]).toMatchObject({ runs: 1, balls: 1 });
  });

  it('records fours and sixes for the batter', () => {
    const innings = inningsAfter(newMatch(), [four, six]);
    expect(innings.runs).toBe(10);
    expect(innings.batters[0]).toMatchObject({ runs: 10, balls: 2, fours: 1, sixes: 1 });
  });

  it('adds a wide to extras and the bowler without using a ball', () => {
    const innings = inningsAfter(newMatch(), [wide]);
    expect(innings).toMatchObject({ runs: 1, legalBalls: 0, extras: { wides: 1 } });
    expect(innings.batters[0].balls).toBe(0);
    expect(innings.bowlers[0]).toMatchObject({ runs: 1, legalBalls: 0, wides: 1 });
  });

  it('rotates the strike when one extra run is taken on a wide', () => {
    const innings = inningsAfter(newMatch(), [{ kind: 'wide', extraRuns: 1 }]);
    expect(innings).toMatchObject({ runs: 2, striker: 1 });
  });

  it('credits no-ball bat runs to the batter and grants a free hit', () => {
    const innings = inningsAfter(newMatch(), [{ kind: 'no-ball', batRuns: 4 }]);
    expect(innings).toMatchObject({ runs: 5, legalBalls: 0, freeHit: true });
    expect(innings.batters[0]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
    expect(innings.bowlers[0].runs).toBe(5);
  });

  it('keeps the free hit through a wide and ends it after a legal ball', () => {
    const afterWide = playAll(newMatch(), [noBall, wide]).state;
    expect(currentInnings(afterWide).freeHit).toBe(true);
    expect(currentInnings(applyDelivery(afterWide, dot, fixedRandom).state).freeHit).toBe(false);
  });

  it('only allows a run out on a free hit', () => {
    const state = playAll(newMatch(), [noBall]).state;
    expect(() => applyDelivery(state, bowled, fixedRandom)).toThrow('free hit');
    const runOut = applyDelivery(state, { kind: 'wicket', dismissal: 'run out' }, fixedRandom);
    expect(currentInnings(runOut.state).wickets).toBe(1);
  });

  it('does not charge byes and leg byes to the bowler or batter', () => {
    const innings = inningsAfter(newMatch(), [
      { kind: 'bye', runs: 1 },
      { kind: 'leg-bye', runs: 2 },
    ]);
    expect(innings).toMatchObject({ runs: 3, legalBalls: 2, extras: { byes: 1, legByes: 2 } });
    expect(innings.bowlers[0].runs).toBe(0);
    expect(innings.batters.map((batter) => batter.runs)).toEqual([0, 0]);
  });
});

describe('wickets', () => {
  it('brings in the next batter and credits the bowler', () => {
    const innings = inningsAfter(newMatch(), [four, bowled]);
    expect(innings).toMatchObject({ wickets: 1, striker: 2, nonStriker: 1 });
    expect(innings.bowlers[0].wickets).toBe(1);
    expect(innings.fallOfWickets).toEqual([{ runs: 4, legalBalls: 2, player: 0 }]);
    expect(innings.partnerships).toHaveLength(2);
  });

  it('does not credit a run out to the bowler and can dismiss the non-striker', () => {
    const innings = inningsAfter(newMatch(), [
      { kind: 'wicket', dismissal: 'run out', nonStrikerOut: true },
    ]);
    expect(innings).toMatchObject({ striker: 0, nonStriker: 2 });
    expect(innings.bowlers[0].wickets).toBe(0);
    expect(innings.batters[1].isOut).toBe(true);
  });

  it('ends the innings when ten wickets fall', () => {
    const result = playAll(newMatch(), repeat(bowled, 10));
    expect(result.inningsEnded).toBe(true);
    expect(currentInnings(result.state)).toMatchObject({ wickets: 10, legalBalls: 10 });
  });
});

describe('overs', () => {
  it('needs six legal deliveries and swaps the strike at the end', () => {
    const result = playAll(newMatch(), [wide, noBall, ...repeat(dot, 6)]);
    const innings = currentInnings(result.state);
    expect(result.completedOver).toEqual({ over: 1, runs: 2 });
    expect(innings).toMatchObject({ legalBalls: 6, striker: 1 });
    expect(innings.overs).toHaveLength(2);
  });

  it('keeps the same batter on strike after a single from the last ball', () => {
    const innings = inningsAfter(newMatch(), [...repeat(dot, 5), single]);
    expect(innings.striker).toBe(0);
  });

  it('reports the ball being attempted for extras', () => {
    expect(playAll(newMatch(), [dot, wide]).delivery).toMatchObject({ over: 1, ball: 2 });
    expect(playAll(newMatch(), [dot, wide, dot]).delivery).toMatchObject({ over: 1, ball: 2 });
  });

  it('credits a maiden when the bowler concedes nothing', () => {
    expect(inningsAfter(newMatch(), repeat(dot, 6)).bowlers[0].maidens).toBe(1);
  });

  it('ends the innings after 120 legal balls and sets the target', () => {
    const result = playAll(newMatch(), repeat(dot, 120));
    expect(result.inningsEnded).toBe(true);
    const next = prepareNextDelivery(result.state, fixedRandom);
    expect(currentInnings(next)).toMatchObject({ number: 2, target: 1 });
  });
});

describe('match results', () => {
  it('ends the chase as soon as the target is reached', () => {
    const chase = chaseAfter([six, ...repeat(bowled, 10)]);
    const result = playAll(chase, [six, wide]);
    expect(result.matchEnded).toBe(true);
    expect(result.state.result?.text).toMatch(/won by 10 wickets$/);
    expect(currentInnings(result.state).legalBalls).toBe(1);
  });

  it('reports a win by runs', () => {
    const chase = chaseAfter([six, ...repeat(bowled, 10)]);
    const result = playAll(chase, repeat(bowled, 10));
    expect(result.state.result?.text).toMatch(/won by 6 runs$/);
  });

  it('reports a tie', () => {
    const chase = chaseAfter([six, ...repeat(bowled, 10)]);
    const result = playAll(chase, [six, ...repeat(bowled, 10)]);
    expect(result.state.result).toMatchObject({ winner: null, text: 'Match tied' });
  });

  it('starts a clean match in the next cycle and keeps the previous result', () => {
    const chase = chaseAfter([six, ...repeat(bowled, 10)]);
    const finished = playAll(chase, [six, wide]).state;
    const next = prepareNextDelivery(finished, fixedRandom);
    expect(next.cycle).toBe(2);
    expect(next.innings).toHaveLength(1);
    expect(currentInnings(next)).toMatchObject({ runs: 0, wickets: 0, legalBalls: 0 });
    expect(next.previousResult).toEqual(finished.result);
  });
});

describe('prediction target', () => {
  it('offers the current over until its first delivery', () => {
    expect(getPredictionTarget(newMatch())).toEqual({ innings: 1, over: 1 });
  });

  it.each([dot, wide, noBall])('moves to the next over after any first delivery', (outcome) => {
    const state = playAll(newMatch(), [outcome]).state;
    expect(getPredictionTarget(state)).toEqual({ innings: 1, over: 2 });
  });

  it('offers the second innings during the last over of the first', () => {
    const state = playAll(newMatch(), repeat(dot, 115)).state;
    expect(getPredictionTarget(state)).toEqual({ innings: 2, over: 1 });
  });

  it('is closed during the last over of the match', () => {
    const chase = chaseAfter([...repeat(six, 1), ...repeat(dot, 119)]);
    expect(getPredictionTarget(playAll(chase, repeat(dot, 115)).state)).toBeNull();
  });
});

describe('complete simulated matches', () => {
  it('keeps every total consistent over many random matches', { timeout: 20_000 }, () => {
    const random = seededRandom(42);
    for (let cycle = 1; cycle <= 40; cycle += 1) {
      let state = createMatch(cycle, random);
      while (!state.result) {
        state = prepareNextDelivery(state, random);
        const outcome = generateOutcome(currentInnings(state), random);
        state = applyDelivery(state, outcome, random).state;
      }
      expect(state.innings).toHaveLength(2);
      for (const innings of state.innings) {
        const card = toInningsCard(innings);
        const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
        const batterRuns = total(card.batters.map((batter) => batter.runs));
        const bowlerRuns = total(card.bowlers.map((bowler) => bowler.runs));
        expect(batterRuns + card.extras.total).toBe(card.runs);
        expect(bowlerRuns + card.extras.byes + card.extras.legByes).toBe(card.runs);
        expect(total(card.overHistory.map((over) => over.runs))).toBe(card.runs);
        expect(total(card.partnerships.map((entry) => entry.runs))).toBe(card.runs);
        expect(total(innings.bowlers.map((bowler) => bowler.legalBalls))).toBe(card.legalBalls);
        expect(card.fallOfWickets).toHaveLength(card.wickets);
        expect(card.legalBalls).toBeLessThanOrEqual(120);
        expect(Math.max(...innings.bowlers.map((bowler) => bowler.legalBalls))).toBeLessThanOrEqual(24);
        innings.overs.slice(1).forEach((over, index) => {
          expect(over.bowler).not.toBe(innings.overs[index].bowler);
        });
      }
    }
  });
});
