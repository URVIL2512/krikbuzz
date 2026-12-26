import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { ServerEvent } from '../../shared/types.js';
import type { RunningServer } from '../../backend/src/createServer.js';
import { DeliveryModel } from '../../backend/src/models/Delivery.js';
import { startDatabase, startTestServer } from '../helpers/server.js';

let database: MongoMemoryReplSet;
let app: RunningServer;
let isDatabaseReachable = true;
const sockets = new Set<Socket>();

const proxy = createServer((client) => {
  if (!isDatabaseReachable) return client.destroy();
  const target = connect(Number(new URL(database.getUri().split(',')[0]).port), '127.0.0.1');
  for (const socket of [client, target]) {
    sockets.add(socket);
    socket.on('error', () => socket.destroy());
  }
  client.on('close', () => target.destroy());
  target.on('close', () => client.destroy());
  client.pipe(target).pipe(client);
});

beforeAll(async () => {
  database = await startDatabase();
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const { port } = proxy.address() as AddressInfo;
  app = await startTestServer({
    uri: `mongodb://127.0.0.1:${port}/outage?directConnection=true`,
    autoSimulate: true,
    env: { SIMULATION_INTERVAL_MS: '200' },
  });
});

afterAll(async () => {
  await app.stop();
  proxy.close();
  await database.stop();
});

it('stops the feed during a database outage and continues without a gap', async () => {
  const seqs: number[] = [];
  app.bus.onEvent((event: ServerEvent) => {
    app.hub.handleEvent(event);
    if (event.type === 'ball') seqs.push(event.seq);
  });
  await delay(1500);

  isDatabaseReachable = false;
  for (const socket of sockets) socket.destroy();
  await delay(500);
  const beforeOutage = seqs.length;
  await delay(3000);
  expect(seqs).toHaveLength(beforeOutage);
  expect((await fetch(`http://127.0.0.1:${app.port}/api/health`)).status).toBe(200);

  isDatabaseReachable = true;
  await expect.poll(() => seqs.length, { timeout: 25_000 }).toBeGreaterThan(beforeOutage + 3);
  expect(seqs).toEqual(seqs.map((_, index) => seqs[0] + index));
  const stored = await DeliveryModel.find().sort({ seq: 1 }).select('seq').lean();
  expect(stored.map(({ seq }) => seq)).toEqual(stored.map((_, index) => index + 1));
});
