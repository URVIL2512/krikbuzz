import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MatchSnapshot, PredictionTarget, ServerEvent } from '../../shared/types.js';
import type { RunningServer } from '../../backend/src/createServer.js';
import { LeaderboardModel } from '../../backend/src/models/LeaderboardEntry.js';
import { MatchModel } from '../../backend/src/models/Match.js';
import { PredictionModel } from '../../backend/src/models/Prediction.js';
import {
  createUser,
  RANDOM,
  ScriptedRandom,
  startDatabase,
  startTestServer,
  type TestUser,
} from '../helpers/server.js';

let database: MongoMemoryReplSet;
let app: RunningServer;
const random = new ScriptedRandom();

beforeAll(async () => {
  database = await startDatabase();
  app = await startTestServer({ uri: database.getUri(), random: random.source });
});

afterAll(async () => {
  await app.stop();
  await database.stop();
});

const predict = (user: TestUser, body: object) =>
  request(app.server)
    .post('/api/matches/demo/predictions')
    .set('Authorization', `Bearer ${user.token}`)
    .send(body);

async function snapshot(): Promise<MatchSnapshot> {
  return (await request(app.server).get('/api/matches/demo')).body.match;
}

async function target(): Promise<PredictionTarget> {
  return (await snapshot()).predictionTarget!;
}

async function play(...values: number[][]): Promise<void> {
  for (const value of values) {
    random.next(...value);
    await app.simulator.playImmediately(1);
  }
}

async function finishOver(): Promise<void> {
  const isOverRunning = async () => {
    const over = (await snapshot()).innings.at(-1)!.overHistory.at(-1);
    return over !== undefined && !over.complete;
  };
  while (await isOverRunning()) await play(RANDOM.dot);
  app.settlement.trigger();
  await app.settlement.waitUntilIdle();
}

describe('prediction rules', () => {
  beforeEach(finishOver);

  it('requires authentication', async () => {
    const response = await request(app.server)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(response.status).toBe(401);
  });

  it('accepts one valid prediction and rejects a second', async () => {
    const user = await createUser(app);
    const open = await target();
    const first = await predict(user, { ...open, bucket: '6-10' });
    expect(first.status).toBe(201);
    expect(first.body.prediction).toMatchObject({ ...open, bucket: '6-10', status: 'accepted' });
    const second = await predict(user, { ...open, bucket: '0-5' });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('already_predicted');
  });

  it('stores one prediction when the same request arrives concurrently', async () => {
    const user = await createUser(app);
    const open = await target();
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => predict(user, { ...open, bucket: '11+' })),
    );
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(9);
    expect(await PredictionModel.countDocuments({ userId: user.id })).toBe(1);
  });

  it('rejects invalid buckets, overs and innings', async () => {
    const user = await createUser(app);
    const open = await target();
    const invalid = [
      { ...open, bucket: '7-9' },
      { ...open, over: 0, bucket: '0-5' },
      { ...open, over: 21, bucket: '0-5' },
      { ...open, innings: 3, bucket: '0-5' },
      { ...open, innings: '1', bucket: '0-5' },
    ];
    for (const body of invalid) expect((await predict(user, body)).status).toBe(400);
  });

  it('rejects overs that are not open yet', async () => {
    const user = await createUser(app);
    const open = await target();
    const response = await predict(user, { innings: 1, over: open.over + 1, bucket: '0-5' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('prediction_not_open');
  });

  it.each([
    ['a normal ball', RANDOM.dot],
    ['a wide', RANDOM.wide],
    ['a no-ball', RANDOM.noBall],
  ])('locks the over when it starts with %s', async (_name, value) => {
    const user = await createUser(app);
    const open = await target();
    await play(value);
    const response = await predict(user, { ...open, bucket: '0-5' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('prediction_locked');
    expect(await PredictionModel.countDocuments({ userId: user.id })).toBe(0);
  });

  it('never accepts a prediction after the first ball in a race', async () => {
    const users = await Promise.all(Array.from({ length: 12 }, () => createUser(app)));
    const open = await target();
    const firstBall = app.simulator.playImmediately(1);
    const responses = await Promise.all(
      users.map((user) => predict(user, { ...open, bucket: '0-5' })),
    );
    await firstBall;
    const ball = (await request(app.server).get('/api/matches/demo')).body.balls[0];
    const accepted = await PredictionModel.find({ ...open, userId: { $in: users.map((user) => user.id) } });
    expect(accepted).toHaveLength(responses.filter((response) => response.status === 201).length);
    expect(accepted.every((prediction) => prediction.status === 'accepted')).toBe(true);
    expect(ball).toMatchObject({ over: open.over });
    expect((await predict(await createUser(app), { ...open, bucket: '0-5' })).status).toBe(409);
  });
});

describe('scoring and leaderboard', () => {
  it('awards 10, 3 and 0 points once and ranks fans', async () => {
    await finishOver();
    await LeaderboardModel.deleteMany({});
    const [low, middle, high] = [
      await createUser(app, 'Low Fan'),
      await createUser(app, 'Middle Fan'),
      await createUser(app, 'High Fan'),
    ];
    const open = await target();
    await predict(low, { ...open, bucket: '0-5' });
    await predict(middle, { ...open, bucket: '6-10' });
    await predict(high, { ...open, bucket: '11+' });

    const events: ServerEvent[] = [];
    app.bus.onEvent((event) => {
      events.push(event);
      app.hub.handleEvent(event);
    });
    await play(RANDOM.four, RANDOM.wide);
    await finishOver();

    const { body } = await request(app.server).get('/api/matches/demo/leaderboard');
    expect(body.leaderboard).toEqual([
      { rank: 1, userId: low.id, name: 'Low Fan', points: 10, correct: 1, predictions: 1, accuracy: 100 },
      { rank: 2, userId: middle.id, name: 'Middle Fan', points: 3, correct: 0, predictions: 1, accuracy: 0 },
      { rank: 3, userId: high.id, name: 'High Fan', points: 0, correct: 0, predictions: 1, accuracy: 0 },
    ]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'prediction_result', ...open, actualRuns: 5, bucket: '0-5' }),
    );
    expect(events.some((event) => event.type === 'leaderboard')).toBe(true);

    const { cycle } = await snapshot();
    const repeated = { cycle, ...open, runs: 5, isVoid: false };
    await MatchModel.updateOne({ matchId: 'demo' }, { $push: { pendingSettlements: repeated } });
    app.settlement.trigger();
    await app.settlement.waitUntilIdle();
    const again = await request(app.server).get('/api/matches/demo/leaderboard');
    expect(again.body.leaderboard).toEqual(body.leaderboard);

    const mine = await request(app.server)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${middle.token}`);
    expect(mine.body.standing).toMatchObject({ rank: 2, points: 3 });
    expect(mine.body.predictions[0]).toMatchObject({ status: 'scored', points: 3, actualRuns: 5 });
  });

  it('voids a prediction when the innings ends before the over starts', async () => {
    const user = await createUser(app);
    await finishOver();
    while ((await snapshot()).innings[0].wickets < 9) await play(RANDOM.wicket);
    if ((await snapshot()).innings[0].legalBalls % 6 === 0) await play(RANDOM.dot);
    const open = await target();
    expect((await predict(user, { ...open, bucket: '6-10' })).status).toBe(201);
    await play(RANDOM.wicket);
    expect((await snapshot()).innings[0].isComplete).toBe(true);
    app.settlement.trigger();
    await app.settlement.waitUntilIdle();
    const stored = await PredictionModel.findOne({ userId: user.id });
    expect(stored).toMatchObject({ status: 'void', points: 0 });
    expect(await LeaderboardModel.countDocuments({ userId: user.id })).toBe(0);
    expect(await target()).toEqual({ innings: 2, over: 1 });
  });
});
