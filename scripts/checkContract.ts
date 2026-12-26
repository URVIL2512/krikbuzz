import { WebSocket } from 'ws';
import type { BallEvent, MatchListItem, ServerEvent } from '../shared/types.js';

const baseUrl = (process.argv[2] ?? 'http://localhost:5000').replace(/\/$/, '');
const matchPath = '/api/matches/demo';
const email = `contract-${Date.now()}@example.com`;
const password = `Check-${crypto.randomUUID()}`;
let failures = 0;

interface Reply {
  status: number;
  body: ReturnType<typeof JSON.parse>;
}

async function call(path: string, body?: object, token?: string): Promise<Reply> {
  const response = await fetch(baseUrl + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  const isJson = response.headers.get('content-type')?.includes('json');
  return { status: response.status, body: isJson ? JSON.parse(text) : text };
}

function check(name: string, passed: boolean, detail: unknown = ''): void {
  if (!passed) failures += 1;
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail)}`}`);
}

async function currentMatch(): Promise<MatchListItem> {
  return (await call('/api/matches')).body.matches[0];
}

function collectEvents(since: number, durationMs: number): Promise<ServerEvent[]> {
  return new Promise((resolve, reject) => {
    const events: ServerEvent[] = [];
    const url = `${baseUrl.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;
    const socket = new WebSocket(url);
    socket.on('message', (data) => events.push(JSON.parse(data.toString())));
    socket.on('error', reject);
    setTimeout(() => {
      socket.terminate();
      resolve(events);
    }, durationMs);
  });
}

function isConsecutive(balls: { seq: number }[]): boolean {
  return balls.every((ball, index) => index === 0 || ball.seq === balls[index - 1].seq + 1);
}

const health = await call('/api/health');
check('health', health.status === 200 && JSON.stringify(health.body) === '{"status":"ok"}');

const page = await call('/leaderboard');
check('web page and client routes are served', String(page.body).includes('<div id="root">'));
check('unknown API route returns 404', (await call('/api/unknown')).status === 404);

const signup = await call('/api/auth/signup', { email, password, name: 'Contract Check', role: 'admin' });
const login = await call('/api/auth/login', { email, password });
const token: string = login.body.token;
check('signup', signup.status === 201 && Boolean(signup.body.token), signup.status);
check('signup ignores a requested admin role', signup.body.user?.role === 'fan');
check('login', login.status === 200 && login.body.user?.email === email, login.status);
const wrongLogin = await call('/api/auth/login', { email, password: 'wrong-password' });
check('wrong password returns 401', wrongLogin.status === 401);

const match = await currentMatch();
check('matches', match.id === 'demo' && match.seq > 0, `seq ${match.seq}`);

const since = Math.max(0, match.seq - 10);
const [{ body: replay }, events] = await Promise.all([
  call(`${matchPath}/balls?since=${since}`),
  collectEvents(since, 15_000),
]);
const missed = replay.balls as BallEvent[];
check('balls?since returns every later ball', missed[0]?.seq === since + 1 && isConsecutive(missed), `${missed.length} balls`);

const liveBalls = events.filter((event) => event.type === 'ball');
const gaps = liveBalls
  .filter((ball) => ball.seq > match.seq + 1)
  .map((ball, index, all) => (index ? Date.parse(ball.timestamp) - Date.parse(all[index - 1].timestamp) : 0));
check('WebSocket replays then continues live', liveBalls[0]?.seq === since + 1 && isConsecutive(liveBalls) && gaps.length >= 4, `${liveBalls.length} balls`);
check('gap between balls is at most 3 seconds', Math.max(...gaps) <= 3000, `${Math.max(...gaps)} ms`);
const aiLines = events.filter((event) => event.type === 'commentary' && event.source === 'ai');
check('AI commentary arrives', aiLines.length > 0, `${aiLines.length} lines in 15 s`);

check('prediction requires login', (await call(`${matchPath}/predictions`, {})).status === 401);
let target = (await currentMatch()).predictionTarget;
for (let attempt = 0; !target && attempt < 20; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  target = (await currentMatch()).predictionTarget;
}
const prediction = { ...target, bucket: '6-10' };
const predictions = [
  await call(`${matchPath}/predictions`, prediction, token),
  await call(`${matchPath}/predictions`, prediction, token),
];
check('prediction saved once', predictions[0].status === 201 && predictions[1].status === 409, predictions.map((reply) => reply.status));
const invalid = await call(`${matchPath}/predictions`, { ...prediction, bucket: '7-8' }, token);
check('invalid bucket returns 400', invalid.status === 400);
check('leaderboard', Array.isArray((await call(`${matchPath}/leaderboard`)).body.leaderboard));

check('simulate without login returns 401', (await call(`${matchPath}/simulate`, {})).status === 401);
check('simulate as a fan returns 403', (await call(`${matchPath}/simulate`, {}, token)).status === 403);

const allowed = await call(`${matchPath}/chat`, { text: 'What a brilliant over!' }, token);
check('clean chat message', allowed.status === 201, allowed.status);
const abusive = await call(`${matchPath}/chat`, { text: 'You are a worthless loser and everyone hates you' }, token);
check('abusive chat message returns 422', abusive.status === 422, abusive.status);
const history = JSON.stringify((await call(`${matchPath}/chat`)).body);
check('blocked message is not in the history', !history.includes('worthless loser'));
const burst = await Promise.all(
  Array.from({ length: 5 }, () => call(`${matchPath}/chat`, { text: 'What a brilliant over!' }, token)),
);
check('sixth message in ten seconds returns 429', burst.some((reply) => reply.status === 429), burst.map((reply) => reply.status));

for (const question of ['What is the score?', 'Who has scored the most runs?', 'Will it rain tomorrow?']) {
  const reply = await call(`${matchPath}/ask`, { question });
  check(`ask "${question}"`, reply.status === 200 && Boolean(reply.body.answer), `${reply.body.answer} [${reply.body.understoodBy}]`);
}

console.log(failures === 0 ? 'CONTRACT PASSED' : `${failures} CONTRACT CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);
