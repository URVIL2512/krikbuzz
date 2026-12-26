import { describe, expect, it } from 'vitest';
import {
  bucketForRuns,
  formatOvers,
  pointsForPrediction,
  requiredRunRate,
  runRate,
  strikeRate,
} from '../../backend/src/cricket/rules.js';

describe('cricket calculations', () => {
  it('formats overs in base six', () => {
    expect(formatOvers(63)).toBe('10.3');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('calculates run rate from legal balls, not decimal overs', () => {
    expect(runRate(84, 63)).toBe(8);
    expect(runRate(84, 63)).not.toBeCloseTo(84 / 10.3, 1);
    expect(runRate(0, 0)).toBe(0);
  });

  it('calculates the required run rate', () => {
    expect(requiredRunRate(50, 30)).toBe(10);
    expect(requiredRunRate(5, 0)).toBeNull();
  });

  it('calculates strike rate and bowler economy', () => {
    expect(strikeRate(30, 20)).toBe(150);
    expect(strikeRate(0, 0)).toBe(0);
    expect(runRate(27, 21)).toBe(7.71);
  });
});

describe('prediction scoring', () => {
  it('places runs in the correct bucket', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketForRuns)).toEqual([
      '0-5', '0-5', '6-10', '6-10', '11+', '11+',
    ]);
  });

  it.each([
    [4, 10, 3, 0],
    [8, 3, 10, 3],
    [14, 0, 3, 10],
  ])('awards points when %i runs are scored', (runs, low, middle, high) => {
    expect(pointsForPrediction('0-5', runs)).toBe(low);
    expect(pointsForPrediction('6-10', runs)).toBe(middle);
    expect(pointsForPrediction('11+', runs)).toBe(high);
  });
});
