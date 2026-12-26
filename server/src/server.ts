import { loadEnv } from './config/env.js';
import { startServer } from './createServer.js';
import { logger } from './utils/logger.js';

const FORCED_EXIT_MS = 10_000;

try {
  const { stop } = await startServer(loadEnv());

  const shutDown = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    setTimeout(() => process.exit(1), FORCED_EXIT_MS).unref();
    stop().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.on('SIGTERM', () => shutDown('SIGTERM'));
  process.on('SIGINT', () => shutDown('SIGINT'));
  process.on('unhandledRejection', (error) => {
    logger.error({ err: error }, 'Unhandled promise rejection');
  });
} catch (error) {
  logger.fatal({ err: error }, 'Server could not start');
  process.exit(1);
}
