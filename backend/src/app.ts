import { existsSync } from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express, { type Express } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import type { AiClient } from './ai/aiClient.js';
import { requireAdmin, requireAuth } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { rateLimit } from './middleware/rateLimit.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createMatchRoutes, type MatchRouteServices } from './routes/matchRoutes.js';
import { createPushRoutes } from './routes/pushRoutes.js';
import type { PushService } from './services/pushService.js';
import type { MatchHub } from './websocket/matchHub.js';

const CLIENT_DIRECTORY = path.resolve('frontend/dist');

export interface AppServices extends MatchRouteServices {
  ai: AiClient;
  hub: MatchHub;
  pushService: PushService;
  isProduction: boolean;
  trustProxyHops: number;
}

function serveClient(app: Express): void {
  if (!existsSync(path.join(CLIENT_DIRECTORY, 'index.html'))) return;
  app.use(
    '/assets',
    express.static(path.join(CLIENT_DIRECTORY, 'assets'), { immutable: true, maxAge: '1y' }),
  );
  app.use(express.static(CLIENT_DIRECTORY, { maxAge: 0 }));
  app.get(/^\/(?!api\/|assets\/|ws$).*/, (_request, response) => {
    response.set('Cache-Control', 'no-cache').sendFile(path.join(CLIENT_DIRECTORY, 'index.html'));
  });
}

export function createApp(services: AppServices): Express {
  const { ai, hub, authService, limiter, pushService, simulator, isProduction } = services;
  const app = express();
  app.set('trust proxy', services.trustProxyHops);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          imgSrc: ["'self'", 'data:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '16kb' }));

  app.use('/api', (request, response, next) => {
    response.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'no-store',
    });
    if (request.method === 'OPTIONS') response.status(204).end();
    else next();
  });

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });
  app.get('/api/time', (_request, response) => {
    response.json({ now: Date.now() });
  });

  app.use('/api', rateLimit(limiter, { name: 'api', limit: 1200, windowMs: 60_000 }));
  app.use('/api/auth', createAuthRoutes(authService, limiter, isProduction));
  app.use('/api/matches', createMatchRoutes(services));
  app.use('/api/push', createPushRoutes(pushService, limiter));

  app.get('/api/admin/metrics', requireAuth(authService), requireAdmin, async (request, response) => {
    response.json({
      requestIp: request.ip,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      databaseConnected: mongoose.connection.readyState === 1,
      webSocketClients: hub.clientCount,
      latestSeq: hub.currentSeq,
      isSimulatorOwner: simulator.isOwner,
      lastBallAt: simulator.lastBallAt,
      lastCommitMs: simulator.lastCommitMs,
      ai: { provider: ai.providerName, usage: await ai.getUsage() },
    });
  });

  app.use('/api', notFound);
  serveClient(app);
  app.use(errorHandler);
  return app;
}
