import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BallEvent } from '../../shared/types.js';
import { ReplayReader } from '../../backend/src/websocket/replayReader.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('shares one database read between clients and later picks up new commentary', async () => {
  let commentary = 'fallback';
  const readBalls = vi.fn(async function* (since: number, until: number) {
    for (let seq = since + 1; seq <= until; seq += 1) yield { seq, commentary } as BallEvent;
  });
  const reader = new ReplayReader(readBalls);
  const readAll = async () => {
    const payloads: string[] = [];
    for await (const chunk of reader.read(0, 3)) payloads.push(...chunk);
    return payloads;
  };

  await readAll();
  commentary = 'from the AI';
  expect((await readAll())[0]).toContain('fallback');
  expect(readBalls).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(15_000);
  expect((await readAll())[0]).toContain('from the AI');
  expect(readBalls).toHaveBeenCalledTimes(2);
});
