import type { Request, RequestHandler } from 'express';
import type { RateLimiter } from '../services/rateLimiter.js';
import { HttpError } from '../utils/httpError.js';

export interface RateLimitOptions {
  name: string;
  limit: number;
  windowMs: number;
  key?: (request: Request) => string;
}

export async function enforceRateLimit(
  limiter: RateLimiter,
  key: string,
  limit: number,
  windowMs: number,
): Promise<void> {
  const { allowed, retryAfterMs } = await limiter.consume(key, limit, windowMs);
  if (allowed) return;
  const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  throw new HttpError(
    429,
    'rate_limited',
    `Too many requests. Try again in ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'}.`,
    { retryAfterSeconds },
  );
}

export function rateLimit(limiter: RateLimiter, options: RateLimitOptions): RequestHandler {
  return async (request, _response, next) => {
    const identity = options.key?.(request) ?? request.ip ?? 'unknown';
    await enforceRateLimit(limiter, `${options.name}:${identity}`, options.limit, options.windowMs);
    next();
  };
}
