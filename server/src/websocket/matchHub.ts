import { WebSocket } from 'ws';
import type { BallEvent, ServerEvent } from '../../../shared/types.js';
import { logger } from '../utils/logger.js';

const MAX_REPLAY_BUFFER = 500;
const SLOW_CLIENT_BYTES = 4 * 1024 * 1024;
const REPLAY_PAUSE_BYTES = 512 * 1024;
const HEARTBEAT_MS = 30_000;

export type BallReader = (since: number, until: number) => AsyncIterable<BallEvent>;

interface HubClient {
  socket: WebSocket;
  lastSeq: number;
  isLive: boolean;
  isAlive: boolean;
  buffer: BallEvent[];
}

export class MatchHub {
  private readonly clients = new Set<HubClient>();
  private readonly heartbeat: NodeJS.Timeout;
  private syncing: Promise<void> | null = null;

  constructor(
    private latestSeq: number,
    private readonly readBalls: BallReader,
  ) {
    this.heartbeat = setInterval(() => this.checkConnections(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  get clientCount(): number {
    return this.clients.size;
  }

  get currentSeq(): number {
    return this.latestSeq;
  }

  addClient(socket: WebSocket, since: number | null): void {
    const client: HubClient = {
      socket,
      lastSeq: Math.min(since ?? this.latestSeq, this.latestSeq),
      isLive: false,
      isAlive: true,
      buffer: [],
    };
    this.clients.add(client);
    socket.on('pong', () => {
      client.isAlive = true;
    });
    socket.on('close', () => this.clients.delete(client));
    socket.on('error', () => socket.terminate());

    this.replay(client).catch((error) => {
      logger.error({ err: error }, 'Replay failed');
      socket.close(1011, 'Replay failed');
    });
  }

  handleEvent(event: ServerEvent): void {
    if (event.type === 'ball') {
      this.handleBall(event);
      return;
    }
    const payload = JSON.stringify(event);
    for (const client of this.clients) this.send(client, payload);
  }

  async syncTo(targetSeq: number): Promise<void> {
    while (this.latestSeq < targetSeq) {
      this.syncing ??= this.broadcastMissing(targetSeq).finally(() => {
        this.syncing = null;
      });
      await this.syncing;
    }
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const client of this.clients) client.socket.close(1001, 'Server restarting');
  }

  private handleBall(ball: BallEvent): void {
    if (ball.seq === this.latestSeq + 1) {
      this.broadcastBall(ball);
    } else if (ball.seq > this.latestSeq) {
      this.syncTo(ball.seq).catch((error) => logger.error({ err: error }, 'Sync failed'));
    }
  }

  private async broadcastMissing(targetSeq: number): Promise<void> {
    const startSeq = this.latestSeq;
    for await (const ball of this.readBalls(startSeq, targetSeq)) {
      if (ball.seq === this.latestSeq + 1) this.broadcastBall(ball);
    }
    if (this.latestSeq < targetSeq && this.latestSeq === startSeq) {
      throw new Error(`Delivery ${startSeq + 1} is missing from the database`);
    }
  }

  private broadcastBall(ball: BallEvent): void {
    this.latestSeq = ball.seq;
    const payload = JSON.stringify(ball);
    for (const client of this.clients) {
      if (!client.isLive) {
        if (client.buffer.length < MAX_REPLAY_BUFFER) client.buffer.push(ball);
      } else if (this.send(client, payload)) {
        client.lastSeq = ball.seq;
      }
    }
  }

  private async replay(client: HubClient): Promise<void> {
    while (client.socket.readyState === WebSocket.OPEN) {
      const highWaterMark = this.latestSeq;
      if (client.lastSeq < highWaterMark) {
        for await (const ball of this.readBalls(client.lastSeq, highWaterMark)) {
          if (client.socket.readyState !== WebSocket.OPEN) return;
          client.socket.send(JSON.stringify(ball));
          client.lastSeq = ball.seq;
          await this.waitForSocket(client.socket);
        }
        if (client.lastSeq < highWaterMark) throw new Error('Replay found a gap in the history');
      }

      const buffered = client.buffer;
      client.buffer = [];
      for (const ball of buffered) {
        if (ball.seq !== client.lastSeq + 1) continue;
        client.socket.send(JSON.stringify(ball));
        client.lastSeq = ball.seq;
      }

      if (client.lastSeq === this.latestSeq) {
        client.isLive = true;
        return;
      }
    }
  }

  private async waitForSocket(socket: WebSocket): Promise<void> {
    while (socket.bufferedAmount > REPLAY_PAUSE_BYTES && socket.readyState === WebSocket.OPEN) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  private send(client: HubClient, payload: string): boolean {
    if (client.socket.readyState !== WebSocket.OPEN) return false;
    if (client.socket.bufferedAmount > SLOW_CLIENT_BYTES) {
      client.socket.terminate();
      return false;
    }
    client.socket.send(payload);
    return true;
  }

  private checkConnections(): void {
    for (const client of this.clients) {
      if (!client.isAlive) {
        client.socket.terminate();
        continue;
      }
      client.isAlive = false;
      client.socket.ping();
    }
  }
}
