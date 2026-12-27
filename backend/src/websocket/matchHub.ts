import type { Duplex } from 'node:stream';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { WebSocket } from 'ws';
import type { BallEvent, ServerEvent } from '../../../shared/types.js';
import { logger } from '../utils/logger.js';
import { type BallReader, ReplayReader } from './replayReader.js';

const MAX_REPLAY_BUFFER = 500;
const SLOW_CLIENT_BYTES = 4 * 1024 * 1024;
const REPLAY_PAUSE_BYTES = 512 * 1024;
const REPLAY_BURST = 100;
const HEARTBEAT_MS = 30_000;

interface HubClient {
  socket: WebSocket;
  connection: Duplex;
  lastSeq: number;
  isLive: boolean;
  isAlive: boolean;
  buffer: ServerEvent[];
}

export class MatchHub {
  private readonly clients = new Set<HubClient>();
  private readonly heartbeat: NodeJS.Timeout;
  private readonly replayReader: ReplayReader;
  private syncing: Promise<void> | null = null;

  constructor(
    private latestSeq: number,
    private readonly readBalls: BallReader,
  ) {
    this.replayReader = new ReplayReader(readBalls);
    this.heartbeat = setInterval(() => this.checkConnections(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  get clientCount(): number {
    return this.clients.size;
  }

  get currentSeq(): number {
    return this.latestSeq;
  }

  addClient(socket: WebSocket, connection: Duplex, since: number | null): void {
    const client: HubClient = {
      socket,
      connection,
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
    for (const client of this.clients) {
      if (!client.isLive) {
        if (client.buffer.length < MAX_REPLAY_BUFFER) client.buffer.push(event);
      } else {
        this.send(client, payload);
      }
    }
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
      await this.sendStoredBalls(client, highWaterMark);

      const buffered = client.buffer;
      client.buffer = [];
      for (const event of buffered) {
        if (event.type === 'ball') {
          if (event.seq !== client.lastSeq + 1) continue;
          client.socket.send(JSON.stringify(event));
          client.lastSeq = event.seq;
        } else {
          client.socket.send(JSON.stringify(event));
        }
      }

      if (client.lastSeq === this.latestSeq) {
        client.isLive = true;
        return;
      }
    }
  }

  private async sendStoredBalls(client: HubClient, until: number): Promise<void> {
    for await (const payloads of this.replayReader.read(client.lastSeq, until)) {
      for (let start = 0; start < payloads.length; start += REPLAY_BURST) {
        if (client.socket.readyState !== WebSocket.OPEN) return;
        const burst = payloads.slice(start, start + REPLAY_BURST);
        client.connection.cork();
        for (const payload of burst) client.socket.send(payload);
        client.connection.uncork();
        client.lastSeq += burst.length;
        await this.waitForSocket(client.socket);
        await nextTurn();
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
