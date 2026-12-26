import { type ChildProcess, spawn } from 'node:child_process';
import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import { RedisMemoryServer } from 'redis-memory-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PASSWORD, startDatabase, TEST_JWT_SECRET } from '../helpers/server.js';
import { FeedClient, isConsecutive } from './client.js';

const PORTS = [5211, 5212];
let database: MongoMemoryReplSet;
let redis: RedisMemoryServer;
const instances: ChildProcess[] = [];

const http = (index: number, path: string) => `http://127.0.0.1:${PORTS[index]}${path}`;
const socket = (index: number, query = 'matchId=demo') =>
  new FeedClient(`ws://127.0.0.1:${PORTS[index]}/ws?${query}`);
const lastSeq = (client: FeedClient) => client.seqs.at(-1) ?? 0;

async function startInstance(index: number): Promise<void> {
  const instance = spawn(process.execPath, ['--import', 'tsx', 'backend/src/server.ts'], {
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      PORT: String(PORTS[index]),
      MONGODB_URI: database.getUri(),
      REDIS_URL: `redis://${await redis.getHost()}:${await redis.getPort()}`,
      JWT_SECRET: TEST_JWT_SECRET,
      AI_PROVIDER: 'mock',
      SIMULATION_INTERVAL_MS: '200',
    },
  });
  instances.push(instance);
  await vi.waitFor(
    async () => {
      const { matches } = await (await fetch(http(index, '/api/matches'))).json();
      expect(matches[0].seq).toBeGreaterThan(0);
    },
    { timeout: 40_000, interval: 250 },
  );
}

async function post(index: number, path: string, body: object, token = ''): Promise<Response> {
  return fetch(http(index, path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

async function signUp(email: string): Promise<string> {
  const response = await post(0, '/api/auth/signup', { email, password: PASSWORD, name: 'Two Servers' });
  return (await response.json()).token;
}

beforeAll(async () => {
  redis = new RedisMemoryServer();
  database = await startDatabase();
  await redis.start();
  await startInstance(0);
  await startInstance(1);
}, 120_000);

afterAll(async () => {
  for (const instance of instances) instance.kill('SIGKILL');
  await database.stop();
  await redis.stop();
});

describe('two application instances', () => {
  it('sends every ball once to clients of both instances with low delay', async () => {
    const clients = [0, 1].flatMap((index) => Array.from({ length: 10 }, () => socket(index)));
    await Promise.all(clients.map((client) => client.opened()));
    await vi.waitFor(() => clients.forEach((client) => expect(client.balls.length).toBeGreaterThan(25)), {
      timeout: 20_000,
    });
    await Promise.all(clients.map((client) => client.close()));
    for (const client of clients) {
      expect(isConsecutive(client.seqs, client.seqs[0])).toBe(true);
      for (const ball of client.balls) {
        expect(client.receivedAt.get(ball.seq)! - Date.parse(ball.timestamp)).toBeLessThan(1000);
      }
    }
  });

  it('shares chat and the chat rate limit across instances', async () => {
    const token = await signUp('shared@example.com');
    const clients = [socket(0), socket(1)];
    await Promise.all(clients.map((client) => client.opened()));
    const statuses: number[] = [];
    for (let count = 0; count < 6; count += 1) {
      const response = await post(count % 2, '/api/matches/demo/chat', { text: `Hello ${count}` }, token);
      statuses.push(response.status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    const chatCount = (client: FeedClient) =>
      client.events.filter((event) => event.type === 'chat').length;
    await vi.waitFor(() => expect(clients.map(chatCount)).toEqual([5, 5]), { timeout: 5000 });
    await Promise.all(clients.map((client) => client.close()));
  });

  it('takes over the simulator when the owner crashes', async () => {
    const client = socket(1);
    await client.opened();
    await vi.waitFor(() => expect(client.balls.length).toBeGreaterThan(5), { timeout: 10_000 });
    instances[0].kill('SIGKILL');
    const seqAtCrash = lastSeq(client);
    await vi.waitFor(() => expect(lastSeq(client)).toBeGreaterThan(seqAtCrash + 15), {
      timeout: 25_000,
    });
    await client.close();
    expect(isConsecutive(client.seqs, client.seqs[0])).toBe(true);

    const { balls } = await (await fetch(http(1, '/api/matches/demo/balls?since=0'))).json();
    expect(isConsecutive(balls.map((ball: { seq: number }) => ball.seq), 1)).toBe(true);
  });
});
