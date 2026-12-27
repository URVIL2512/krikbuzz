import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RunningServer } from '../../backend/src/createServer.js';
import { startDatabase, startTestServer } from '../helpers/server.js';
import { FeedClient, isConsecutive } from './client.js';

let database: MongoMemoryReplSet;
let app: RunningServer;
const start = () =>
  startTestServer({
    uri: database.getUri(),
    random: Math.random,
    autoSimulate: true,
    env: { SIMULATION_INTERVAL_MS: '50' },
  });
const feedUrl = (query: string) => `ws://127.0.0.1:${app.port}/ws?${query}`;
const waitForSeq = (client: FeedClient, seq: number) =>
  vi.waitFor(() => expect(client.seqs.at(-1) ?? 0).toBeGreaterThanOrEqual(seq), {
    timeout: 10_000,
    interval: 20,
  });

beforeAll(async () => {
  database = await startDatabase();
  app = await start();
});

afterAll(async () => {
  await app.stop();
  await database.stop();
});

describe('WebSocket feed', () => {
  it('replays from since=0 and continues live without gaps', async () => {
    await vi.waitFor(() => expect(app.hub.currentSeq).toBeGreaterThan(30), { timeout: 10_000 });
    const joinedAt = app.hub.currentSeq;
    const client = new FeedClient(feedUrl('matchId=demo&since=0'));
    await waitForSeq(client, joinedAt + 20);
    await client.close();
    expect(isConsecutive(client.seqs, 1)).toBe(true);
  });

  it('starts with the next live ball when since is omitted', async () => {
    const client = new FeedClient(feedUrl('matchId=demo'));
    await client.opened();
    const joinedAt = app.hub.currentSeq;
    await waitForSeq(client, joinedAt + 5);
    await client.close();
    expect(client.seqs[0]).toBeGreaterThan(joinedAt - 3);
    expect(isConsecutive(client.seqs, client.seqs[0])).toBe(true);
  });

  it('ball events carry the resulting match snapshot directly, and only ball has a top-level seq', async () => {
    const client = new FeedClient(feedUrl('matchId=demo'));
    const joinedAt = app.hub.currentSeq;
    await waitForSeq(client, joinedAt + 3);
    await client.close();
    expect(client.balls.length).toBeGreaterThan(0);
    expect(client.balls.every((ball) => ball.match?.seq === ball.seq)).toBe(true);
    expect(client.events.filter((event) => event.type !== 'ball' && 'seq' in event)).toEqual([]);
  });

  it('delivers missed balls in order after a disconnect', async () => {
    const first = new FeedClient(feedUrl('matchId=demo'));
    await first.opened();
    await waitForSeq(first, app.hub.currentSeq + 5);
    await first.close();
    const lastSeq = first.seqs.at(-1)!;
    await vi.waitFor(() => expect(app.hub.currentSeq).toBeGreaterThan(lastSeq + 10), { timeout: 10_000 });

    const missedUntil = app.hub.currentSeq;
    const second = new FeedClient(feedUrl(`matchId=demo&since=${lastSeq}`));
    await waitForSeq(second, missedUntil + 10);
    await second.close();
    expect(isConsecutive(second.seqs, lastSeq + 1)).toBe(true);
  });

  it('survives many clients joining at random points while balls arrive', async () => {
    const current = app.hub.currentSeq;
    const clients = Array.from({ length: 40 }, (_, index) => {
      const since = Math.floor((current * index) / 40);
      return { since, client: new FeedClient(feedUrl(`matchId=demo&since=${since}`)) };
    });
    await Promise.all(clients.map(({ client }) => waitForSeq(client, current + 15)));
    await Promise.all(clients.map(({ client }) => client.close()));
    for (const { since, client } of clients) expect(isConsecutive(client.seqs, since + 1)).toBe(true);
  });

  it('resumes the sequence after a server restart', async () => {
    const before = new FeedClient(feedUrl('matchId=demo'));
    await before.opened();
    await waitForSeq(before, app.hub.currentSeq + 3);
    const closed = new Promise((resolve) => before.socket.once('close', resolve));
    await app.stop();
    await closed;
    const lastSeq = before.seqs.at(-1)!;

    app = await start();
    const after = new FeedClient(feedUrl(`matchId=demo&since=${lastSeq}`));
    await waitForSeq(after, lastSeq + 10);
    await after.close();
    expect(isConsecutive(after.seqs, lastSeq + 1)).toBe(true);
  });

  it('rejects unknown matches and invalid sequences during the handshake', async () => {
    await expect(new FeedClient(feedUrl('matchId=nope&since=0')).opened()).rejects.toThrow('404');
    await expect(new FeedClient(feedUrl('matchId=demo&since=-1')).opened()).rejects.toThrow('400');
    await expect(new FeedClient(feedUrl('matchId=demo&since=abc')).opened()).rejects.toThrow('400');
  });
});
