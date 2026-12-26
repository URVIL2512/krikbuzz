import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { generateVAPIDKeys } from 'web-push';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ServerEvent } from '../../shared/types.js';
import { AiClient } from '../../backend/src/ai/aiClient.js';
import type { RunningServer } from '../../backend/src/createServer.js';
import type { AppliedDelivery } from '../../backend/src/cricket/types.js';
import { InningsSummaryModel } from '../../backend/src/models/InningsSummary.js';
import { PushSubscriptionModel } from '../../backend/src/models/PushSubscription.js';
import { PushService } from '../../backend/src/services/pushService.js';
import { buildInningsFacts } from '../../backend/src/services/summaryFacts.js';
import { SummaryService } from '../../backend/src/services/summaryService.js';
import { bowled, four, newMatch, playAll, repeat } from '../helpers/cricket.js';
import { FakeAi, startDatabase, startTestServer } from '../helpers/server.js';

let database: MongoMemoryReplSet;
let app: RunningServer;
const vapid = generateVAPIDKeys();
const vapidEnv = {
  VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PRIVATE_KEY: vapid.privateKey,
  VAPID_SUBJECT: 'mailto:test@example.com',
};

beforeAll(async () => {
  database = await startDatabase();
  app = await startTestServer({ uri: database.getUri(), env: vapidEnv });
});

afterAll(async () => {
  await app.stop();
  await database.stop();
});

describe('innings summaries', () => {
  const ai = new FakeAi();
  const events: ServerEvent[] = [];
  const { state } = playAll(newMatch(), [four, ...repeat(bowled, 10)]);
  const summaries = () =>
    new SummaryService('demo', new AiClient(ai, 1000), app.bus);

  async function addPendingSummary(cycle: number): Promise<void> {
    await InningsSummaryModel.create({
      matchId: 'demo',
      cycle,
      innings: 1,
      team: 'IND',
      availableAt: new Date(0),
      ...buildInningsFacts(state, 1),
    });
  }

  beforeAll(() => app.bus.onEvent((event) => events.push(event)));

  it('stores, broadcasts and serves a grounded AI summary with three highlights', async () => {
    await addPendingSummary(1);
    ai.respond = () => ({
      summary: 'India were bowled out for 4 in a very short innings.',
      highlights: ['India scored 4 runs.', 'All 10 wickets fell.', 'The bowlers stayed in control.'],
    });
    await summaries().tick();
    const { body } = await request(app.server).get('/api/matches/demo/summaries');
    expect(body.summaries[0]).toMatchObject({ cycle: 1, source: 'ai' });
    expect(body.summaries[0].highlights).toHaveLength(3);
    expect(events).toContainEqual(expect.objectContaining({ type: 'innings_summary' }));
  });

  it('retries invented numbers and then uses a factual fallback', async () => {
    await addPendingSummary(2);
    ai.requests = [];
    ai.respond = () => ({
      summary: 'India scored 987 runs in a record innings.',
      highlights: ['A great day.', 'A great match.', 'A great crowd.'],
    });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await summaries().tick();
      await InningsSummaryModel.updateMany({ status: 'pending' }, { availableAt: new Date(0) });
    }
    const stored = await InningsSummaryModel.findOne({ cycle: 2 });
    expect(ai.requests).toHaveLength(3);
    expect(stored).toMatchObject({ status: 'done', source: 'fallback' });
    expect(stored?.summary).toContain('4/10');
    expect(stored?.highlights).toHaveLength(3);
  });
});

describe('wicket notifications', () => {
  const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
  const subscribe = (url: string) =>
    request(app.server)
      .post('/api/push/subscriptions')
      .send({ endpoint: url, keys: { p256dh: 'abc_-1', auth: 'def' } });

  it('saves a subscription once and rejects unknown hosts', async () => {
    expect((await request(app.server).get('/api/push/key')).body.publicKey).toBe(vapid.publicKey);
    expect((await subscribe(endpoint('active'))).status).toBe(201);
    expect((await subscribe(endpoint('active'))).status).toBe(201);
    expect((await subscribe('https://internal.example.com/hook')).status).toBe(400);
    expect(await PushSubscriptionModel.countDocuments()).toBe(1);
  });

  it('notifies each device once per wicket and removes expired devices', async () => {
    await subscribe(endpoint('expired'));
    const deliver = vi.fn(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith('expired')) throw Object.assign(new Error(), { statusCode: 410 });
    });
    const push = new PushService(vapidEnv, deliver as never);
    const wicket: AppliedDelivery = playAll(newMatch(), [four, bowled]);
    await push.notifyWicket('demo', wicket, 2);
    await push.notifyWicket('demo', playAll(newMatch(), [four]), 1);
    expect(deliver).toHaveBeenCalledTimes(2);
    const [, payload] = deliver.mock.calls[0] as unknown as [unknown, string];
    expect(JSON.parse(payload)).toMatchObject({ tag: 'wicket-2', body: expect.stringContaining('4/1') });
    expect((await PushSubscriptionModel.find()).map((entry) => entry.endpoint)).toEqual([endpoint('active')]);
  });

  it('unsubscribes a device', async () => {
    const response = await request(app.server)
      .delete('/api/push/subscriptions')
      .send({ endpoint: endpoint('active') });
    expect(response.status).toBe(204);
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
  });
});
