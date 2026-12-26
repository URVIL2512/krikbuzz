import type { BallEvent } from '../../../shared/types.js';

const CHUNK_SIZE = 500;
const MAX_CACHED_CHUNKS = 200;
const CACHE_MS = 15_000;

export type BallReader = (since: number, until: number) => AsyncIterable<BallEvent>;

export class ReplayReader {
  private readonly chunks = new Map<string, Promise<string[]>>();

  constructor(private readonly readBalls: BallReader) {}

  async *read(since: number, until: number): AsyncGenerator<string[]> {
    let position = since;
    while (position < until) {
      const chunkStart = Math.floor(position / CHUNK_SIZE) * CHUNK_SIZE;
      const chunkEnd = Math.min(chunkStart + CHUNK_SIZE, until);
      const payloads = await this.loadChunk(chunkStart, chunkEnd);
      yield payloads.slice(position - chunkStart);
      position = chunkEnd;
    }
  }

  private loadChunk(start: number, end: number): Promise<string[]> {
    const key = `${start}-${end}`;
    const cached = this.chunks.get(key);
    if (cached) return cached;

    const loading = this.readChunk(start, end);
    this.chunks.set(key, loading);
    loading.catch(() => this.chunks.delete(key));
    setTimeout(() => this.chunks.delete(key), CACHE_MS).unref();
    if (this.chunks.size > MAX_CACHED_CHUNKS) {
      this.chunks.delete(this.chunks.keys().next().value!);
    }
    return loading;
  }

  private async readChunk(start: number, end: number): Promise<string[]> {
    const payloads: string[] = [];
    for await (const ball of this.readBalls(start, end)) {
      if (ball.seq !== start + payloads.length + 1) break;
      payloads.push(JSON.stringify(ball));
    }
    if (payloads.length !== end - start) {
      throw new Error(`The delivery history has a gap after ${start + payloads.length}`);
    }
    return payloads;
  }
}
