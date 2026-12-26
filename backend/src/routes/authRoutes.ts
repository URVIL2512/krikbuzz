import { type CookieOptions, type Request, type Response, Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import type { UserDocument } from '../models/User.js';
import { type AuthService, SESSION_DURATION_MS, toUserView } from '../services/authService.js';
import type { RateLimiter } from '../services/rateLimiter.js';
import { parseInput } from '../utils/validate.js';

const SESSION_COOKIE = 'krikbuzz_session';
const FIFTEEN_MINUTES = 15 * 60 * 1000;

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));

export const signupSchema = z.object({
  email,
  password: z
    .string()
    .min(8, 'Password must contain at least 8 characters')
    .refine((value) => Buffer.byteLength(value) <= 72, 'Password is too long'),
  name: z
    .string()
    .trim()
    .min(2, 'Name must contain at least 2 characters')
    .max(40, 'Name must contain at most 40 characters'),
});

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(200),
});

function readSessionCookie(request: Request): string | undefined {
  const cookies = (request.headers.cookie ?? '').split(';').map((cookie) => cookie.trim());
  return cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`))?.split('=')[1];
}

function loginAttemptKey(request: Request): string {
  const attemptedEmail = typeof request.body?.email === 'string' ? request.body.email : '';
  return `${request.ip}:${attemptedEmail.trim().toLowerCase().slice(0, 254)}`;
}

export function createAuthRoutes(
  authService: AuthService,
  limiter: RateLimiter,
  isProduction: boolean,
): Router {
  const router = Router();
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/api/auth',
  };

  async function startSession(response: Response, user: UserDocument, status: number) {
    const sessionToken = await authService.createSession(user);
    response
      .cookie(SESSION_COOKIE, sessionToken, { ...cookieOptions, maxAge: SESSION_DURATION_MS })
      .status(status)
      .json({ token: authService.createAccessToken(user), user: toUserView(user) });
  }

  router.post(
    '/signup',
    rateLimit(limiter, { name: 'signup', limit: 100, windowMs: FIFTEEN_MINUTES }),
    async (request, response) => {
      const input = parseInput(signupSchema, request.body);
      await startSession(response, await authService.signup(input), 201);
    },
  );

  router.post(
    '/login',
    rateLimit(limiter, {
      name: 'login',
      limit: 20,
      windowMs: FIFTEEN_MINUTES,
      key: loginAttemptKey,
    }),
    async (request, response) => {
      const input = parseInput(loginSchema, request.body);
      await startSession(response, await authService.login(input.email, input.password), 200);
    },
  );

  router.post('/refresh', async (request, response) => {
    const user = await authService.restoreSession(readSessionCookie(request));
    if (!user) {
      response.json({ token: null, user: null });
      return;
    }
    response.json({ token: authService.createAccessToken(user), user: toUserView(user) });
  });

  router.post('/logout', async (request, response) => {
    await authService.endSession(readSessionCookie(request));
    response.clearCookie(SESSION_COOKIE, cookieOptions).status(204).end();
  });

  router.get('/me', requireAuth(authService), (_request, response) => {
    response.json({ user: toUserView(currentUser(response)) });
  });

  return router;
}
