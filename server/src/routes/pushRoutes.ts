import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from '../middleware/rateLimit.js';
import { DEMO_MATCH_ID } from '../services/matchService.js';
import { isTrustedPushEndpoint, type PushService } from '../services/pushService.js';
import type { RateLimiter } from '../services/rateLimiter.js';
import { HttpError } from '../utils/httpError.js';
import { parseInput } from '../utils/validate.js';

const endpoint = z
  .string()
  .max(1000)
  .refine(isTrustedPushEndpoint, 'This push service is not supported');
const base64Url = z.string().regex(/^[\w-]+=*$/).max(200);
const subscriptionSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: base64Url, auth: base64Url }),
});

export function createPushRoutes(pushService: PushService, limiter: RateLimiter): Router {
  const router = Router();
  router.use(rateLimit(limiter, { name: 'push', limit: 30, windowMs: 60_000 }));

  router.get('/key', (_request, response) => {
    response.json({ publicKey: pushService.publicKey });
  });

  router.post('/subscriptions', async (request, response) => {
    if (!pushService.publicKey) {
      throw new HttpError(503, 'push_unavailable', 'Notifications are not configured');
    }
    const subscription = parseInput(subscriptionSchema, request.body);
    await pushService.subscribe({ matchId: DEMO_MATCH_ID, ...subscription });
    response.status(201).json({ subscribed: true });
  });

  router.delete('/subscriptions', async (request, response) => {
    const input = parseInput(z.object({ endpoint }), request.body);
    await pushService.unsubscribe(input.endpoint);
    response.status(204).end();
  });

  return router;
}
