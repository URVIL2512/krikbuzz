import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import type { AiProvider, AiRequest, AiResponse } from '../../backend/src/ai/provider.js';
import { loadEnv } from '../../backend/src/config/env.js';
import { type RunningServer, startServer } from '../../backend/src/createServer.js';

export const TEST_JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
export const PASSWORD = 'StrongPassword123!';

export const RANDOM = { dot: [0], four: [0.8], wide: [0.96, 0], noBall: [0.98, 0], wicket: [0.93, 0.7] };

export class ScriptedRandom {
  private values: number[] = [];
  next = (...values: number[]) => this.values.push(...values);
  source = () => this.values.shift() ?? 0;
}

export class FakeAi implements AiProvider {
  readonly name = 'fake';
  requests: { system: string; input: Record<string, unknown> }[] = [];
  respond: (input: Record<string, unknown>) => unknown | Promise<unknown> = () => ({
    allowed: true,
    reason: 'clean',
  });

  async generateJson(aiRequest: AiRequest): Promise<AiResponse> {
    const input = JSON.parse(aiRequest.input) as Record<string, unknown>;
    this.requests.push({ system: aiRequest.system, input });
    const answer = await this.respond(input);
    return { text: JSON.stringify(answer), inputTokens: 1, outputTokens: 1 };
  }
}

export async function startDatabase(): Promise<MongoMemoryReplSet> {
  return MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
}

export interface TestServerOptions {
  uri: string;
  ai?: AiProvider | null;
  random?: () => number;
  autoSimulate?: boolean;
  env?: Record<string, string>;
}

export async function startTestServer(options: TestServerOptions): Promise<RunningServer> {
  const env = loadEnv({
    NODE_ENV: 'test',
    PORT: '0',
    MONGODB_URI: options.uri,
    JWT_SECRET: TEST_JWT_SECRET,
    ...options.env,
  });
  return startServer(env, {
    aiProvider: options.ai ?? null,
    autoSimulate: options.autoSimulate ?? false,
    random: options.random,
  });
}

export interface TestUser {
  id: string;
  token: string;
  email: string;
}

let userCount = 0;

export async function createUser(app: RunningServer, name = 'Test Fan'): Promise<TestUser> {
  userCount += 1;
  const email = `fan${userCount}@example.com`;
  const response = await request(app.server)
    .post('/api/auth/signup')
    .send({ email, password: PASSWORD, name });
  return { id: response.body.user.id, token: response.body.token, email };
}
