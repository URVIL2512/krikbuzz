import jwt from 'jsonwebtoken';
import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../backend/src/createServer.js';
import { UserModel } from '../../backend/src/models/User.js';
import {
  createUser,
  PASSWORD,
  startDatabase,
  startTestServer,
  TEST_JWT_SECRET,
} from '../helpers/server.js';

let database: MongoMemoryReplSet;
let app: RunningServer;

beforeAll(async () => {
  database = await startDatabase();
  app = await startTestServer({ uri: database.getUri() });
});

afterAll(async () => {
  await app.stop();
  await database.stop();
});

const post = (path: string, body: object) => request(app.server).post(path).send(body);
const me = (token?: string) => {
  const call = request(app.server).get('/api/auth/me');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
};

describe('signup', () => {
  it('returns the contract shape and hides the password hash', async () => {
    const response = await post('/api/auth/signup', {
      email: '  Fan@Example.com ',
      password: PASSWORD,
      name: 'Urvil',
    });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      token: expect.any(String),
      user: { id: expect.any(String), name: 'Urvil', email: 'fan@example.com', role: 'fan' },
    });
    const stored = await UserModel.findOne({ email: 'fan@example.com' }).select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^\$2b\$10\$/);
  });

  it('rejects a duplicate email regardless of letter case', async () => {
    const response = await post('/api/auth/signup', {
      email: 'FAN@example.com',
      password: PASSWORD,
      name: 'Copy',
    });
    expect(response.status).toBe(409);
  });

  it('ignores an admin role supplied by the client', async () => {
    const response = await post('/api/auth/signup', {
      email: 'sneaky@example.com',
      password: PASSWORD,
      name: 'Sneaky',
      role: 'admin',
    });
    expect(response.body.user.role).toBe('fan');
    expect((await UserModel.findOne({ email: 'sneaky@example.com' }))?.role).toBe('fan');
  });

  it.each([
    { email: 'not-an-email', password: PASSWORD, name: 'Fan' },
    { email: 'short@example.com', password: 'short', name: 'Fan' },
    { email: { $gt: '' }, password: PASSWORD, name: 'Fan' },
    {},
  ])('rejects invalid input %#', async (body) => {
    expect((await post('/api/auth/signup', body)).status).toBe(400);
  });
});

describe('login', () => {
  it('returns a working token for valid credentials', async () => {
    const { email } = await createUser(app);
    const response = await post('/api/auth/login', { email: email.toUpperCase(), password: PASSWORD });
    expect(response.status).toBe(200);
    expect((await me(response.body.token)).body.user.email).toBe(email);
  });

  it('rejects a wrong password and an unknown email with the same message', async () => {
    const { email } = await createUser(app);
    const wrong = await post('/api/auth/login', { email, password: 'WrongPassword1' });
    const unknown = await post('/api/auth/login', { email: 'nobody@example.com', password: 'x' });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body.error).toBe(unknown.body.error);
  });

  it('rejects NoSQL operators', async () => {
    const response = await post('/api/auth/login', { email: { $ne: null }, password: { $ne: null } });
    expect(response.status).toBe(400);
  });

  it('limits repeated attempts for one account', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 21; attempt += 1) {
      const response = await post('/api/auth/login', { email: 'target@example.com', password: 'x' });
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});

describe('tokens and sessions', () => {
  it('rejects missing, invalid, expired and wrongly signed tokens', async () => {
    const { id } = await createUser(app);
    const expired = jwt.sign({}, TEST_JWT_SECRET, { subject: id, expiresIn: -10 });
    const forged = jwt.sign({}, 'another-secret-that-is-long-enough-123', { subject: id });
    const unsigned = jwt.sign({}, '', { subject: id, algorithm: 'none' });
    for (const token of [undefined, 'garbage', expired, forged, unsigned]) {
      expect((await me(token)).status).toBe(401);
    }
  });

  it('restores a session from the cookie until logout', async () => {
    const browser = request.agent(app.server);
    await browser
      .post('/api/auth/signup')
      .send({ email: 'cookie@example.com', password: PASSWORD, name: 'Cookie Fan' });
    const restored = await browser.post('/api/auth/refresh');
    expect(restored.body.user.email).toBe('cookie@example.com');
    expect((await browser.post('/api/auth/logout')).status).toBe(204);
    expect((await browser.post('/api/auth/refresh')).body).toEqual({ token: null, user: null });
  });
});

describe('admin authorization', () => {
  const simulate = (token?: string) => {
    const call = request(app.server).post('/api/matches/demo/simulate').send({});
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  };

  it('returns 401 for guests, 403 for fans and 200 for admins', async () => {
    const user = await createUser(app);
    expect((await simulate()).status).toBe(401);
    expect((await simulate(user.token)).status).toBe(403);

    await UserModel.updateOne({ email: user.email }, { role: 'admin' });
    const response = await simulate(user.token);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ballsPlayed: 1, latestSeq: 1 });
  });
});

describe('request limits', () => {
  it('rejects malformed and oversized bodies', async () => {
    const malformed = await request(app.server)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(malformed.status).toBe(400);
    const large = await post('/api/auth/login', { email: 'x'.repeat(20_000), password: 'x' });
    expect(large.status).toBe(413);
  });
});
