import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient, type RedisClientType } from 'redis';
import type { ServerEvent } from '../../../shared/types.js';
import { logger } from '../utils/logger.js';

const REDIS_CONNECT_WAIT_MS = 5000;

type EventHandler = (event: ServerEvent) => void;

export class EventBus {
  readonly instanceId = randomUUID();
  private handler: EventHandler = () => {};
  private subscriber: RedisClientType | null = null;

  constructor(private readonly redis: RedisClientType | null) {}

  onEvent(handler: EventHandler): void {
    this.handler = handler;
  }

  subscribe(matchId: string): void {
    if (!this.redis) return;
    this.startSubscriber(matchId).catch((error) =>
      logger.error({ err: error }, 'Redis subscription failed'),
    );
  }

  private async startSubscriber(matchId: string): Promise<void> {
    this.subscriber = this.redis!.duplicate({ disableOfflineQueue: false });
    this.subscriber.on('error', (error) => logger.warn({ err: error }, 'Redis subscriber error'));
    await this.subscriber.connect();
    await this.subscriber.subscribe(`match:${matchId}`, (payload) => {
      const { origin, event } = JSON.parse(payload) as { origin: string; event: ServerEvent };
      if (origin !== this.instanceId) this.handler(event);
    });
  }

  publish(event: ServerEvent): void {
    this.handler(event);
    if (!this.redis?.isReady) return;
    this.redis
      .publish(`match:${event.matchId}`, JSON.stringify({ origin: this.instanceId, event }))
      .catch((error) => logger.warn({ err: error }, 'Redis publish failed'));
  }

  async close(): Promise<void> {
    if (this.subscriber?.isOpen) this.subscriber.destroy();
  }
}

export async function connectRedis(url: string | undefined): Promise<RedisClientType | null> {
  if (!url) return null;
  const client: RedisClientType = createClient({ url, disableOfflineQueue: true });
  client.on('error', (error) => logger.warn({ err: error }, 'Redis error'));
  const connecting = client.connect().catch((error) => {
    logger.error({ err: error }, 'Redis connection failed');
  });
  await Promise.race([connecting, delay(REDIS_CONNECT_WAIT_MS)]);
  return client;
}
