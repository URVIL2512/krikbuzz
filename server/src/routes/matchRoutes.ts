import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type Request, Router } from 'express';
import { z } from 'zod';
import type { BallEvent } from '../../../shared/types.js';
import { OVERS_PER_INNINGS, PREDICTION_BUCKETS } from '../cricket/rules.js';
import { toMatchListItem } from '../cricket/snapshot.js';
import { currentUser, requireAdmin, requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { type Match, MatchModel } from '../models/Match.js';
import type { AskService } from '../services/askService.js';
import type { AuthService } from '../services/authService.js';
import type { ChatService } from '../services/chatService.js';
import { readBalls, readRecentBalls } from '../services/deliveryStore.js';
import { getLeaderboard, getUserStanding } from '../services/leaderboardService.js';
import { getMatch, snapshotOf } from '../services/matchService.js';
import { getUserPredictions, submitPrediction } from '../services/predictionService.js';
import type { RateLimiter } from '../services/rateLimiter.js';
import type { SimulatorService } from '../services/simulatorService.js';
import { getSummaries } from '../services/summaryService.js';
import { parseInput } from '../utils/validate.js';

const RECENT_BALLS = 60;
const MINUTE = 60_000;
const STREAM_CHUNK_LENGTH = 64 * 1024;

const wholeNumber = z.string().regex(/^\d{1,15}$/, 'Use a whole number of 0 or more');
const sinceSchema = z.object({ since: wholeNumber.default('0').transform(Number) });
const feedSchema = z.object({
  before: wholeNumber.transform(Number).optional(),
  limit: wholeNumber.default('60').transform((value) => Math.min(200, Math.max(1, Number(value)))),
});
const chatHistorySchema = z.object({
  before: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid message id').optional(),
  limit: wholeNumber.default('40').transform((value) => Math.min(100, Math.max(1, Number(value)))),
});
const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)], 'Innings must be 1 or 2'),
  over: z.number().int().min(1).max(OVERS_PER_INNINGS),
  bucket: z.enum(PREDICTION_BUCKETS, 'Bucket must be 0-5, 6-10 or 11+'),
});
const chatSchema = z.object({
  text: z
    .string('Enter a message')
    .trim()
    .min(1, 'Enter a message')
    .max(280, 'Messages can contain at most 280 characters'),
});
const askSchema = z.object({
  question: z
    .string('Enter a question')
    .trim()
    .min(2, 'Enter a question')
    .max(300, 'Questions can contain at most 300 characters'),
});
const simulateSchema = z.object({ balls: z.number().int().min(1).max(6).default(1) });

async function* streamBallsAsJson(balls: AsyncIterable<BallEvent>): AsyncGenerator<string> {
  let chunk = '{"balls":[';
  let separator = '';
  for await (const ball of balls) {
    chunk += separator + JSON.stringify(ball);
    separator = ',';
    if (chunk.length > STREAM_CHUNK_LENGTH) {
      yield chunk;
      chunk = '';
    }
  }
  yield `${chunk}]}`;
}

function readMatchId(request: Request): string {
  return String(request.params.id);
}

export interface MatchRouteServices {
  authService: AuthService;
  askService: AskService;
  chatService: ChatService;
  simulator: SimulatorService;
  limiter: RateLimiter;
}

export function createMatchRoutes(services: MatchRouteServices): Router {
  const { authService, askService, chatService, simulator, limiter } = services;
  const router = Router();
  const authenticated = requireAuth(authService);

  router.get('/', async (_request, response) => {
    const matches = await MatchModel.find().lean<Match[]>();
    response.json({
      matches: matches.map((match) => toMatchListItem(match.matchId, match.state, match.seq)),
    });
  });

  router.get('/:id', async (request, response) => {
    const match = await getMatch(readMatchId(request));
    response.json({
      match: snapshotOf(match),
      balls: await readRecentBalls(match.matchId, match.seq + 1, RECENT_BALLS),
    });
  });

  router.get('/:id/balls', async (request, response) => {
    const { since } = parseInput(sinceSchema, request.query);
    const { matchId, seq } = await getMatch(readMatchId(request));
    response.type('json');
    try {
      await pipeline(Readable.from(streamBallsAsJson(readBalls(matchId, since, seq))), response);
    } catch (error) {
      if (!response.destroyed) throw error;
    }
  });

  router.get('/:id/feed', async (request, response) => {
    const { before, limit } = parseInput(feedSchema, request.query);
    const { matchId, seq } = await getMatch(readMatchId(request));
    response.json({ balls: await readRecentBalls(matchId, before ?? seq + 1, limit) });
  });

  router.get('/:id/summaries', async (request, response) => {
    const { matchId } = await getMatch(readMatchId(request));
    response.json({ summaries: await getSummaries(matchId) });
  });

  router.get('/:id/leaderboard', async (request, response) => {
    const { matchId } = await getMatch(readMatchId(request));
    response.json({ leaderboard: await getLeaderboard(matchId) });
  });

  router.get('/:id/predictions/me', authenticated, async (request, response) => {
    const { matchId } = await getMatch(readMatchId(request));
    const user = currentUser(response);
    const [predictions, standing] = await Promise.all([
      getUserPredictions(matchId, user._id),
      getUserStanding(matchId, user._id),
    ]);
    response.json({ predictions, standing });
  });

  router.post('/:id/predictions', authenticated, async (request, response) => {
    const input = parseInput(predictionSchema, request.body);
    const prediction = await submitPrediction(
      readMatchId(request),
      currentUser(response)._id,
      input,
    );
    response.status(201).json({ prediction });
  });

  router.get('/:id/chat', async (request, response) => {
    const { before, limit } = parseInput(chatHistorySchema, request.query);
    const { matchId } = await getMatch(readMatchId(request));
    response.json(await chatService.history(matchId, limit, before));
  });

  router.post('/:id/chat', authenticated, async (request, response) => {
    const { text } = parseInput(chatSchema, request.body);
    const { matchId } = await getMatch(readMatchId(request));
    const message = await chatService.send(matchId, currentUser(response), text);
    response.status(201).json({ message });
  });

  router.post(
    '/:id/ask',
    rateLimit(limiter, { name: 'ask', limit: 30, windowMs: MINUTE }),
    async (request, response) => {
      const { question } = parseInput(askSchema, request.body);
      response.json(await askService.answer(readMatchId(request), question));
    },
  );

  router.post('/:id/simulate', authenticated, requireAdmin, async (request, response) => {
    const { balls } = parseInput(simulateSchema, request.body ?? {});
    await getMatch(readMatchId(request));
    const latestSeq = await simulator.playImmediately(balls);
    response.json({ ballsPlayed: balls, latestSeq });
  });

  return router;
}
