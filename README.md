# Krikbuzz Live

**Every ball. Every moment.**

Krikbuzz Live is a real-time match centre for a simulated T20 between India and Australia. A new ball is bowled about every two seconds, around the clock. Fans watch the live score, predict the runs in the next over, chat, and ask an AI assistant about the match. All players are fictional and the match is always labelled as simulated.

> Live application: not deployed yet. This line will hold the real link after deployment.

![Live match on desktop](docs/screenshots/desktop-live.png)

| Mobile | Scorecard | Leaderboard | Offline |
| --- | --- | --- | --- |
| ![Live match](docs/screenshots/mobile-live.png) | ![Scorecard](docs/screenshots/mobile-scorecard.png) | ![Leaderboard](docs/screenshots/mobile-leaderboard.png) | ![Offline score](docs/screenshots/mobile-offline.png) |

More: [Ask the Match](docs/screenshots/desktop-ask.png), [light theme](docs/screenshots/desktop-light.png), [chat](docs/screenshots/mobile-chat.png), [predictions](docs/screenshots/mobile-predict.png).

## Features

- Live scoreboard, commentary, scorecard, over history, partnerships and fall of wickets
- Native WebSocket feed that replays missed balls in order after a disconnect
- Over predictions worth 10, 3 or 0 points, with a leaderboard
- Fan chat with AI moderation in English, Hindi and Hinglish, limited to 5 messages in 10 seconds
- AI commentary for each ball, checked against the ball data before it is shown
- Ask the Match: typed or spoken questions, answered from stored match data
- AI innings summaries with three highlights
- Installable app with an offline scorecard, and push notifications for wickets
- Optional Redis support for several server instances
- Dark and light themes, layouts from 280 px phones to 2560 px monitors, including rotated phones

## Technology

| Part | Tools |
| --- | --- |
| Frontend | React 19, Vite 8, TypeScript, Tailwind CSS 4, React Router, Zustand, TanStack Query, Motion, Radix Dialog |
| Backend | Node.js 24, Express 5, native `ws`, Mongoose 9, Zod, JWT, bcrypt, Pino |
| Data | MongoDB replica set (Atlas), optional Redis |
| AI | Google Gemini `gemini-3.5-flash-lite`, or any OpenAI-compatible endpoint |
| Tests | Vitest, Supertest, mongodb-memory-server, Playwright |

## Folders

| Folder | Contents |
| --- | --- |
| `frontend/` | React app, service worker and icons |
| `backend/` | Express API, WebSocket, cricket engine and AI services |
| `shared/` | TypeScript types used by both |
| `scripts/` | Setup, load test and contract check |
| `tests/` | Unit, integration, WebSocket and browser tests |

One `package.json` in the main folder installs and runs everything.

## Architecture in short

One Node.js process serves the React app, the REST API and the WebSocket. The simulator saves each ball in a MongoDB transaction and only then broadcasts it. AI commentary is added later, so a slow AI never delays the score.

## Run it locally

You need Node.js 24 or newer.

```bash
npm install
npm run generate:secrets
npm run dev:db
```

`generate:secrets` creates `.env` with private keys. `dev:db` starts a local MongoDB replica set on port 27018; keep it running. If you use Atlas, set `MONGODB_URI` in `.env` and skip `dev:db`.

Add your Gemini key to `.env` as `GEMINI_API_KEY`, then in a second terminal:

```bash
npm run check:env
npm run dev
```

Open http://localhost:5173. The API runs on port 5000.

Without an AI key the match still runs with factual commentary, but chat posting returns 503 because messages cannot be checked.

## Environment variables

| Name | Needed | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | Replica set connection string, including the database name |
| `JWT_SECRET` | Yes | At least 32 characters, signs access tokens |
| `GEMINI_API_KEY` | Yes for AI | Commentary, moderation, questions and summaries |
| `GEMINI_MODEL` | No | Default `gemini-3.5-flash-lite` |
| `NODE_ENV` | Production | Set to `production` when hosted |
| `PORT` | No | Default 5000; most hosts set it |
| `TRUST_PROXY_HOPS` | Hosted | Number of proxies in front of the server, usually 1 |
| `SIMULATION_INTERVAL_MS` | No | Time between balls, default 2000, maximum 3000 |
| `AI_COMMENTARY_WAIT_MS` | No | How long balls are collected for one AI request, default 6000 |
| `AI_IDLE_COMMENTARY` | No | `false` stops commentary requests when nobody is watching |
| `AI_DAILY_REQUEST_LIMIT` | No | Hard daily cap, default 12000 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | For push | Created by `generate:secrets`; the subject is a `mailto:` address |
| `REDIS_URL` | No | Needed only for more than one server instance |
| `JWT_EXPIRES_IN`, `LOG_LEVEL` | No | Defaults `2h` and `info` |
| `AI_PROVIDER`, `AI_COMPATIBLE_URL`, `AI_COMPATIBLE_KEY`, `AI_COMPATIBLE_MODEL` | No | Use another provider by setting `AI_PROVIDER=openai-compatible` |

No secret is sent to the browser, and no variable uses the `VITE_` prefix.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Server and client with reload |
| `npm run build` then `npm start` | Production build and start |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm test` | Unit tests |
| `npm run test:integration`, `npm run test:ws` | API and WebSocket tests |
| `npm run test:e2e` | Browser tests (first run `npx playwright install chromium`) |
| `npm run test:contract -- <url>` | Checks the public contract on a running server |
| `npm run test:load -- <url> 50 30` | 50 clients observing 30 balls |
| `npm run smoke:ai` | Small real test of the AI provider |
| `npm run create:admin -- <email>` | Promotes an existing account |

`test:contract` creates one test account and a few chat messages on the server it checks.

## Admin setup

Signup always creates a fan account, even if the request asks for a role. To create an administrator, sign up in the app, then run `npm run create:admin -- you@example.com` on a machine whose `.env` points to the same database. An administrator can call `POST /api/matches/demo/simulate` and `GET /api/admin/metrics`.

## API and WebSocket

To watch the feed from a terminal:

```bash
npx wscat -c "ws://localhost:5000/ws?matchId=demo&since=0"
```

```js
const socket = new WebSocket('ws://localhost:5000/ws?matchId=demo&since=120');
socket.onmessage = ({ data }) => {
  const event = JSON.parse(data);
  if (event.type === 'ball') console.log(event.seq, event.commentary);
};
```

## What breaks first at 100,000 fans

Sending, not storage or the database. Every ball and score update would be written to 100,000 sockets from one CPU thread, and the server also refuses more than 10,000 connections by default. The fix is horizontal: run many WebSocket servers behind a load balancer, set `REDIS_URL` so `EventBus` forwards each ball to every instance, and let any instance replay a reconnecting client from MongoDB. This part already exists and is tested with two instances (`tests/websocket/twoInstances.test.ts`); it has not been load-tested past 50 simulated clients.

## Known limitations

- Commentary first appears as a factual line and is replaced by the AI line a few seconds later.
- If the AI provider is down or out of quota, chat posting returns a retryable 503 and commentary stays factual.
- Voice input depends on the browser. Chrome, Edge and Safari support it; Firefox does not and shows a message instead. Listening to answers works in all of them.
- On iPhone, push notifications work only after the app is added to the home screen.
- There is one match, with id `demo`.
- Ball history is never deleted, so storage grows by roughly 11 to 15 MB a day.

## Future improvements

- Archive old matches to cheaper storage
- Separate the simulator from the web servers
- More than one match at a time
- Email verification and password reset
