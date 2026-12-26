import { WebSocket } from 'ws';
import type { BallEvent, ServerEvent } from '../../shared/types.js';

export class FeedClient {
  readonly balls: BallEvent[] = [];
  readonly receivedAt = new Map<number, number>();
  readonly events: ServerEvent[] = [];
  readonly socket: WebSocket;

  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.on('message', (data) => {
      const event = JSON.parse(data.toString()) as ServerEvent;
      this.events.push(event);
      if (event.type !== 'ball') return;
      this.balls.push(event);
      this.receivedAt.set(event.seq, Date.now());
    });
  }

  get seqs(): number[] {
    return this.balls.map((ball) => ball.seq);
  }

  opened(): Promise<void> {
    if (this.socket.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.socket.once('open', resolve);
      this.socket.once('error', reject);
    });
  }

  async close(): Promise<void> {
    if (this.socket.readyState === WebSocket.CLOSED) return;
    await new Promise<void>((resolve) => {
      this.socket.once('close', () => resolve());
      this.socket.close();
    });
  }
}

export function isConsecutive(seqs: number[], first: number): boolean {
  return seqs.every((seq, index) => seq === first + index);
}
