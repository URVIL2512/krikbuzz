import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../backend/src/createServer.js';
import { DeliveryModel } from '../../backend/src/models/Delivery.js';
import { InningsSummaryModel } from '../../backend/src/models/InningsSummary.js';
import { MatchModel } from '../../backend/src/models/Match.js';
import { startDatabase, startTestServer } from '../helpers/server.js';

let database: MongoMemoryReplSet;
let app: RunningServer;

beforeAll(async () => {
  database = await startDatabase();
  app = await startTestServer({ uri: database.getUri(), random: Math.random });
  await app.simulator.playImmediately(20);
});

afterAll(async () => {
  await app.stop();
  await database.stop();
});

const get = (path: string) => request(app.server).get(path);

describe('public endpoints', () => {
  it('reports health', async () => {
    const response = await get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('lists the demo match', async () => {
    const response = await get('/api/matches');
    expect(response.status).toBe(200);
    expect(response.body.matches).toHaveLength(1);
    expect(response.body.matches[0]).toMatchObject({ id: 'demo', status: 'live', seq: 20, latestSeq: 20 });
  });

  it('returns a snapshot with recent balls', async () => {
    const { body } = await get('/api/matches/demo');
    expect(body.match).toMatchObject({ id: 'demo', seq: 20, isSimulated: true });
    expect(body.balls[0].seq).toBe(20);
  });

  it('returns JSON errors for unknown matches and endpoints', async () => {
    for (const path of ['/api/matches/nope', '/api/matches/nope/balls?since=0', '/api/matches/nope/leaderboard', '/api/missing']) {
      const response = await get(path);
      expect(response.status).toBe(404);
      expect(response.body.error).toEqual(expect.any(String));
    }
  });
});

describe('missed deliveries', () => {
  it('returns every ball after since in ascending order', async () => {
    const { body } = await get('/api/matches/demo/balls?since=15');
    expect(body.balls.map((ball: { seq: number }) => ball.seq)).toEqual([16, 17, 18, 19, 20]);
    expect(body.balls[0]).toMatchObject({
      type: 'ball',
      matchId: 'demo',
      innings: 1,
      over: expect.any(Number),
      ball: expect.any(Number),
      runs: expect.any(Number),
      isWicket: expect.any(Boolean),
      isLegal: expect.any(Boolean),
      batsman: expect.any(String),
      bowler: expect.any(String),
      timestamp: expect.stringMatching(/^\d{4}-.*Z$/),
    });
  });

  it('supports since=0, a missing since and a since beyond the end', async () => {
    expect((await get('/api/matches/demo/balls?since=0')).body.balls).toHaveLength(20);
    expect((await get('/api/matches/demo/balls')).body.balls).toHaveLength(20);
    expect((await get('/api/matches/demo/balls?since=999')).body.balls).toEqual([]);
  });

  it.each(['-1', 'abc', '1.5', '', '1&since=2'])('rejects since=%s', async (since) => {
    expect((await get(`/api/matches/demo/balls?since=${since}`)).status).toBe(400);
  });

  it('does not truncate a long history', async () => {
    const [template] = await DeliveryModel.find({ seq: 20 }).lean();
    const extra = Array.from({ length: 6000 }, (_, index) => {
      const { _id, ...delivery } = template;
      return { ...delivery, seq: 21 + index };
    });
    await DeliveryModel.insertMany(extra);
    await MatchModel.updateOne({ matchId: 'demo' }, { seq: 6020 });
    const { body } = await get('/api/matches/demo/balls?since=0');
    expect(body.balls).toHaveLength(6020);
    expect(body.balls.every((ball: { seq: number }, index: number) => ball.seq === index + 1)).toBe(true);
    await DeliveryModel.deleteMany({ seq: { $gt: 20 } });
    await MatchModel.updateOne({ matchId: 'demo' }, { seq: 20 });
  });
});

describe('persistence', () => {
  it('enforces unique sequence numbers in the database', async () => {
    const [delivery] = await DeliveryModel.find({ seq: 1 }).lean();
    const { _id, ...copy } = delivery;
    await expect(DeliveryModel.create(copy)).rejects.toMatchObject({ code: 11000 });
  });

  it('continues the same match and sequence after a restart', async () => {
    const before = (await get('/api/matches/demo')).body.match;
    await app.stop();
    app = await startTestServer({ uri: database.getUri(), random: Math.random });
    expect((await get('/api/matches/demo')).body.match).toEqual(before);
    await app.simulator.playImmediately(1);
    const after = (await get('/api/matches/demo')).body.match;
    expect(after.seq).toBe(21);
    expect(after.innings[0].runs).toBeGreaterThanOrEqual(before.innings[0].runs);
    expect(await MatchModel.countDocuments()).toBe(1);
  });

  it('keeps the sequence increasing across innings and match cycles', async () => {
    while ((await MatchModel.findOne())!.state.cycle < 2) await app.simulator.playImmediately(6);
    const { body } = await get('/api/matches/demo/balls?since=0');
    const balls = body.balls as { seq: number; cycle: number; innings: number }[];
    expect(balls.every((ball, index) => ball.seq === index + 1)).toBe(true);
    expect(new Set(balls.map((ball) => `${ball.cycle}-${ball.innings}`))).toEqual(
      new Set(['1-1', '1-2', '2-1']),
    );
    expect(await InningsSummaryModel.countDocuments({ cycle: 1 })).toBe(2);
  });
});
