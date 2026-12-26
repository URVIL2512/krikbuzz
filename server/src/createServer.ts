import { createServer as createHttpServer, type Server } from 'node:http';
import { AiClient, createProvider } from './ai/aiClient.js';
import type { AiProvider } from './ai/provider.js';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import type { Env } from './config/env.js';
import type { RandomSource } from './cricket/types.js';
import { AskService } from './services/askService.js';
import { AuthService } from './services/authService.js';
import { ChatService } from './services/chatService.js';
import { CommentaryService } from './services/commentaryService.js';
import { readBalls } from './services/deliveryStore.js';
import { connectRedis, EventBus } from './services/eventBus.js';
import { DEMO_MATCH_ID, ensureDemoMatch, getMatch } from './services/matchService.js';
import { ModerationService } from './services/moderationService.js';
import { PushService } from './services/pushService.js';
import { MemoryRateLimiter, RedisRateLimiter } from './services/rateLimiter.js';
import { SettlementService } from './services/settlementService.js';
import { SimulatorService } from './services/simulatorService.js';
import { SummaryService } from './services/summaryService.js';
import { logger } from './utils/logger.js';
import { MatchHub } from './websocket/matchHub.js';
import { attachSocketServer } from './websocket/socketServer.js';
import { BackgroundWorker } from './workers/backgroundWorker.js';

export interface ServerOverrides {
  aiProvider?: AiProvider | null;
  autoSimulate?: boolean;
  random?: RandomSource;
}

export interface RunningServer {
  server: Server;
  port: number;
  hub: MatchHub;
  bus: EventBus;
  simulator: SimulatorService;
  settlement: SettlementService;
  commentary: CommentaryService;
  stop: () => Promise<void>;
}

export async function startServer(
  env: Env,
  overrides: ServerOverrides = {},
): Promise<RunningServer> {
  await connectDatabase(env.MONGODB_URI);
  await ensureDemoMatch();

  const redis = await connectRedis(env.REDIS_URL);
  const memoryLimiter = new MemoryRateLimiter();
  const limiter = redis ? new RedisRateLimiter(redis, memoryLimiter) : memoryLimiter;
  const bus = new EventBus(redis);

  const { seq } = await getMatch(DEMO_MATCH_ID);
  const hub = new MatchHub(seq, (since, until) => readBalls(DEMO_MATCH_ID, since, until));
  bus.onEvent((event) => hub.handleEvent(event));
  bus.subscribe(DEMO_MATCH_ID);

  const provider =
    overrides.aiProvider === undefined ? createProvider(env) : overrides.aiProvider;
  const ai = new AiClient(provider, env.AI_DAILY_REQUEST_LIMIT);
  const pushService = new PushService(env);
  const settlement = new SettlementService(DEMO_MATCH_ID, bus);
  const summaries = new SummaryService(DEMO_MATCH_ID, ai, bus);
  const commentary = new CommentaryService({
    matchId: DEMO_MATCH_ID,
    ai,
    bus,
    hasViewers: () => hub.clientCount > 0,
    activeWaitMs: env.AI_COMMENTARY_WAIT_MS,
    generateWhenIdle: env.AI_IDLE_COMMENTARY,
  });

  const simulator = new SimulatorService({
    matchId: DEMO_MATCH_ID,
    intervalMs: env.SIMULATION_INTERVAL_MS,
    hub,
    bus,
    random: overrides.random,
    onBallCommitted: (applied, ballSeq) => {
      if (applied.completedOver || applied.inningsEnded) settlement.trigger();
      if (applied.delivery.isWicket) {
        pushService
          .notifyWicket(DEMO_MATCH_ID, applied, ballSeq)
          .catch((error) => logger.error({ err: error }, 'Wicket notification failed'));
      }
    },
  });

  const app = createApp({
    ai,
    hub,
    limiter,
    pushService,
    simulator,
    authService: new AuthService(env),
    askService: new AskService(ai),
    chatService: new ChatService(limiter, new ModerationService(ai), bus),
    isProduction: env.NODE_ENV === 'production',
    trustProxyHops: env.TRUST_PROXY_HOPS,
  });

  const server = createHttpServer(app);
  const sockets = attachSocketServer(server, new Map([[DEMO_MATCH_ID, hub]]));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(env.PORT, '0.0.0.0', resolve);
  });

  const worker = new BackgroundWorker(
    [
      async () => settlement.trigger(),
      () => summaries.tick(),
      () => commentary.tick(),
    ],
    () => simulator.isOwner,
  );
  if (overrides.autoSimulate !== false) {
    simulator.start();
    worker.start();
  }

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : env.PORT;
  if (!ai.isConfigured) {
    logger.warn('No AI provider is configured: chat posting is disabled and commentary is factual');
  }
  logger.info({ port, ai: ai.providerName, redis: redis !== null }, 'Krikbuzz Live is running');

  let stopping: Promise<void> | null = null;
  const shutDown = async () => {
    await simulator.stop();
    await worker.stop();
    await settlement.waitUntilIdle();
    await commentary.waitUntilIdle();
    hub.close();
    sockets.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await bus.close();
    if (redis?.isOpen) redis.destroy();
    await disconnectDatabase();
  };
  const stop = () => (stopping ??= shutDown());

  return { server, port, hub, bus, simulator, settlement, commentary, stop };
}
