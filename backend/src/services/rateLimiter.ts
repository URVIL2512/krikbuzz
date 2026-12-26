import { randomUUID } from 'node:crypto';
import type { RedisClientType } from 'redis';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, { times: number[]; expiresAt: number }>();
  private lastCleanup = Date.now();

  constructor(private readonly now: () => number = () => Date.now()) {}

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = this.now();
    this.removeExpired(now);
    const times = (this.hits.get(key)?.times ?? []).filter((time) => time > now - windowMs);
    if (times.length >= limit) {
      return { allowed: false, retryAfterMs: times[0] + windowMs - now };
    }
    times.push(now);
    this.hits.set(key, { times, expiresAt: now + windowMs });
    return { allowed: true, retryAfterMs: 0 };
  }

  private removeExpired(now: number): void {
    if (now - this.lastCleanup < 60_000) return;
    this.lastCleanup = now;
    for (const [key, entry] of this.hits) {
      if (entry.expiresAt <= now) this.hits.delete(key);
    }
  }
}

const SLIDING_WINDOW_SCRIPT = `
local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return tonumber(oldest[2]) + window - now
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 0
`;

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: RedisClientType,
    private readonly fallback: RateLimiter,
  ) {}

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    if (!this.redis.isReady) return this.fallback.consume(key, limit, windowMs);
    try {
      const retryAfterMs = Number(
        await this.redis.eval(SLIDING_WINDOW_SCRIPT, {
          keys: [`rate:${key}`],
          arguments: [String(limit), String(windowMs), randomUUID()],
        }),
      );
      return { allowed: retryAfterMs === 0, retryAfterMs };
    } catch {
      return this.fallback.consume(key, limit, windowMs);
    }
  }
}
