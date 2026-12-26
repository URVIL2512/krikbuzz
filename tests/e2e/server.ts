import { startDatabase } from '../helpers/server.js';
import { loadEnv } from '../../backend/src/config/env.js';
import { startServer } from '../../backend/src/createServer.js';

const database = await startDatabase();
const app = await startServer(
  loadEnv({
    NODE_ENV: 'test',
    PORT: process.env.E2E_PORT ?? '5100',
    MONGODB_URI: database.getUri(),
    JWT_SECRET: 'end-to-end-secret-that-is-long-enough',
    AI_PROVIDER: 'mock',
    SIMULATION_INTERVAL_MS: process.env.E2E_INTERVAL ?? '800',
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: 'mailto:test@example.com',
  }),
);

process.on('SIGTERM', async () => {
  await app.stop();
  await database.stop();
  process.exit(0);
});
