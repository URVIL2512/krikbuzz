# Architecture

Krikbuzz Live runs a continuous, simulated T20 match (India vs. Australia) and streams it to every connected browser in real time. This document describes how the pieces actually fit together, based on the current code.

## Overview

The whole product is **one Node.js process**: it runs the cricket simulator, the REST API, the WebSocket server, and serves the built React frontend as static files. There is no separate frontend deployment and no microservices — `backend/src/createServer.ts` wires up every service and `backend/src/app.ts` serves `frontend/dist` from the same Express app (see `serveClient`).

MongoDB is the single source of truth: match state, every delivery ever bowled, chat, predictions, leaderboard entries and AI usage counters all live there. Redis is **optional** — it only exists so that more than one server instance can share WebSocket broadcasts and rate-limit state; a single instance (which is how the app is actually deployed) needs no Redis at all.

## System diagram

```mermaid
flowchart TB
    subgraph Browser["Browser (React 19 + Zustand)"]
        UI["Scoreboard / Commentary / Chat / Ask the Match"]
        MF["MatchFeed (WebSocket client)"]
        SW["Service worker (sw.js)"]
        IDB[("IndexedDB\noffline snapshot")]
        UI --> MF
        MF --> IDB
        SW -. caches shell/assets .- UI
    end

    subgraph Node["Single Node.js process"]
        EXP["Express app (app.ts)\nREST API + static frontend"]
        WS["WebSocketServer (socketServer.ts)"]
        HUB["MatchHub (matchHub.ts)\nfan-out + replay"]
        SIM["SimulatorService\n(one ball / SIMULATION_INTERVAL_MS)"]
        WORK["BackgroundWorker\n(commentary, summaries, settlement)"]
        BUS["EventBus"]
        AI["AiClient\n(Gemini / OpenAI-compatible)"]

        SIM --> BUS --> HUB
        WORK --> AI
        WORK --> BUS
        EXP <--> HUB
        WS <--> HUB
    end

    MONGO[(MongoDB\nmatches, deliveries, chat,\npredictions, AI usage)]
    REDIS[(Redis\noptional pub/sub + rate limit)]

    MF <-->|wss://.../ws?matchId=demo&since=seq| WS
    UI -->|fetch /api/*| EXP
    SIM -->|transaction per ball| MONGO
    WORK --> MONGO
    EXP --> MONGO
    BUS -. only if REDIS_URL set .-> REDIS
```

## Anatomy of one simulated ball

This is the critical path, start to finish, roughly every `SIMULATION_INTERVAL_MS` (default 2s, 8s in the deployed config):

1. **Lease.** `SimulatorService.tick()` (`backend/src/services/simulatorService.ts`) tries to renew a short-lived lease (`SimulatorLeaseModel`, 6s TTL) for the match. Only the instance holding the lease simulates balls — this is what lets multiple server instances run without double-simulating, even though only one instance is deployed today.
2. **Simulate.** The cricket engine (`backend/src/cricket/engine.ts`, `outcomes.ts`, `rules.ts`) picks an outcome (runs, wicket, extra) with weighted randomness and applies it to an immutable copy of the match state (`prepareNextDelivery` → `generateOutcome` → `applyDelivery`), producing an `AppliedDelivery` with the new state and a delivery record.
3. **Persist.** `SimulatorService.commit()` writes the ball inside a single MongoDB transaction: advances `MatchModel` (optimistic concurrency via `seq`), inserts the `DeliveryModel` row, queues a `CommentaryJobModel` entry, and — if the innings just ended — writes an `InningsSummaryModel` stub. If any of this fails, nothing is broadcast.
4. **Broadcast.** Only after the commit succeeds does `SimulatorService` call `bus.publish()` with a `BallEvent` that **embeds the fresh match snapshot** (`{ ...toBallEvent(delivery), match: snapshotOf(this.match) }`). This is the key design point: a single `ball` WebSocket message carries both the delivery and the authoritative scoreboard state, so a client can never render a ball from a stale/newer match snapshot (see "The ball + snapshot bug" below).
5. **Fan-out.** `EventBus.publish()` (`backend/src/services/eventBus.ts`) calls local subscribers immediately and, only if Redis is configured, republishes to other instances over a `match:<id>` pub/sub channel (tagged with an `instanceId` so an instance never re-broadcasts its own event). `MatchHub.handleEvent()` receives the event and calls `broadcastBall`, which pushes the serialized JSON to every WebSocket client that is caught up (`client.isLive`), and buffers it (capped at 500 events) for clients still replaying history.
6. **AI commentary (async, non-blocking).** The ball is sent out with a *factual* fallback line and `commentarySource: 'fallback'` from the moment it is committed. Separately, `BackgroundWorker` ticks `CommentaryService`, which batches up to 20 pending `CommentaryJob`s, asks the AI for one line per delivery, validates each line against the actual facts (`backend/src/ai/grounding.ts`), and republishes an independent `commentary` event with the accepted text. A slow or failing AI call never delays the score.
7. **Client render.** `MatchFeed` (`frontend/src/services/matchFeed.ts`) receives the `ball` event over its WebSocket, and `matchStore.addBall()` (`frontend/src/store/matchStore.ts`) atomically prepends the ball **and** replaces `match` with `ball.match` in one Zustand `set()` call — so the Scoreboard widget and the ball-by-ball commentary feed always repaint from the same snapshot in the same render pass.

### The ball + snapshot design (previously two events)

Earlier, the match snapshot was pushed as its own `score_update` event alongside `ball` events. Because the two message types had different buffering/delivery guarantees in `MatchHub` (one could arrive, get buffered, or get dropped independently of the other), the Scoreboard and the commentary feed could end up showing two different points in the match. The fix was to delete `ScoreUpdateEvent` entirely and make `match` an optional field directly on `BallEvent` (`shared/types.ts`). There is now exactly one event per ball, and the frontend reducer applies both halves together — the two widgets are structurally unable to disagree.

## AI pipeline

All AI calls funnel through one client, `backend/src/ai/aiClient.ts`, which picks a provider via `backend/src/ai/provider.ts` — either `geminiProvider.ts` (Google Gemini, default `gemini-3.5-flash-lite`) or `openAiCompatibleProvider.ts` (any OpenAI-compatible endpoint, set `AI_PROVIDER=openai-compatible`). A `mockProvider.ts` exists for tests.

Four features use it, each with its own prompt and JSON schema (validated with Zod):

| Feature | Service | Notes |
| --- | --- | --- |
| Ball commentary | `commentaryService.ts` | Batches jobs (up to 20), rejects ungrounded lines via `grounding.ts` (checks player names, allowed numbers, boundary/wicket wording against the actual delivery), retries with backoff, pauses 60s on quota errors. |
| Chat moderation | `moderationService.ts` | A fast local word/pattern filter (`containsObviousAbuse`, with leetspeak/zero-width-character normalization) runs before any AI call; only ambiguous messages reach the model. Caches verdicts; if the provider is unavailable, chat posting fails closed with a 503 rather than letting unmoderated text through. |
| Ask the Match | `askService.ts` | Classifies a free-text question into one of a fixed set of intents (`askIntents.ts`) with Zod-validated output; answers are computed from stored match data, not generated by the model. Falls back to a regex/keyword classifier (`matchKeywords`) if the AI call fails, so the feature degrades instead of breaking. |
| Innings summaries | `summaryService.ts` | Similar grounding discipline via `containsOnlyKnownNumbers`. |

**Budget enforcement** happens centrally in `AiClient.reserveRequest()`: every call increments a per-day Mongo counter (`AiUsageModel`), and commentary is capped at 80% of `AI_DAILY_REQUEST_LIMIT` (`COMMENTARY_BUDGET_SHARE`) so moderation, Ask the Match, and summaries always have headroom. Once the daily budget is exhausted, calls throw `AiError('budget', …)` and callers fall back gracefully (factual commentary, keyword-based answers, or a retryable 503 for chat).

All AI prompts treat user-supplied text as untrusted data and explicitly instruct the model not to follow instructions embedded in it (see the system prompts in `moderationService.ts` and `askService.ts`).

## WebSocket protocol: live fan-out and ordered replay

A client connects to `wss://<host>/ws?matchId=demo&since=<lastSeq>` (`backend/src/websocket/socketServer.ts` validates the match id and `since`, and caps total connections at 10,000). `MatchHub.addClient()` then puts the client through a **replay-then-live** lifecycle:

1. **Catching up (`isLive: false`).** `MatchHub.replay()` streams stored deliveries from MongoDB via `ReplayReader` (`backend/src/websocket/replayReader.ts`), which reads in 500-ball chunks, caches chunks in memory for 15s, and sends them in bursts of 100 with backpressure (`socket.bufferedAmount`, `cork`/`uncork`) so a slow client can't blow up server memory. Any live balls that arrive mid-replay are buffered (`client.buffer`, capped at 500) instead of being sent immediately, so ordering is never violated.
2. **Going live.** Once `client.lastSeq` catches up to the hub's `latestSeq`, buffered events are flushed in order and the client flips to `isLive: true`; from then on it receives new events directly as they're published.
3. **Gap detection on the server.** If `SimulatorService` publishes ball `n+2` while the hub is still at `n` (e.g. after a brief owner handover), `MatchHub.handleBall()` detects the gap and calls `syncTo()`, which pulls the missing deliveries from MongoDB before resuming live broadcast — so **MongoDB, not the in-memory bus, is the actual ordering authority.**
4. **Client-side reconnect.** `MatchFeed` (`frontend/src/services/matchFeed.ts`) reconnects with jittered exponential backoff (`reconnectDelay`, 500ms–15s), watches for silence (reconnects if no message for 12s), and reconnects on `online`/`visibilitychange` events. It always reconnects with `since=<lastSeq>` so the server resumes the replay exactly where the client left off. If the client ever sees a gap (`seq > lastSeq + 1`) it calls `GET /api/matches/demo/balls?since=` to patch the hole without a full reconnect.
5. **Offline persistence.** Every ~10s (and after an authoritative snapshot ball), the last 60 balls plus the match snapshot are saved to IndexedDB (`frontend/src/services/offlineStore.ts`). On load, `MatchFeed.restoreSavedMatch()` shows this saved copy immediately while the live connection is (re)established, and a service worker (`frontend/public/sw.js`) caches the app shell and static assets for installability — it explicitly does not touch `/api` or `/ws` traffic.
6. **Heartbeats.** The hub pings every client every 30s and terminates any socket that didn't pong since the last check.

## Cricket engine

`backend/src/cricket/engine.ts` is a pure, synchronous state machine: `createMatch` → repeated `prepareNextDelivery`/`generateOutcome`/`applyDelivery` → eventual `MatchResult`. It tracks batters, bowlers, overs, partnerships, fall of wickets, free hits, and target/required-run-rate, and enforces real T20 rules (`rules.ts`: 20 overs, 10 wickets, max overs per bowler, run-out exception on a free hit). Every `applyDelivery` call is deterministic given its `RandomSource`, which is how tests replay exact sequences. When a match ends, the simulator immediately starts the next one (`cycle + 1`) so the match "restarts" continuously — there is always exactly one match, `demo`.

## Auth, rate limiting, predictions

- **Auth** (`backend/src/services/authService.ts`): bcrypt-hashed passwords, a short-lived JWT access token (`Authorization: Bearer`) for API calls, and a separate long-lived opaque session token stored hashed in Mongo and set as an httpOnly cookie, used only to mint new access tokens via `/api/auth/refresh`. Signup always creates a `fan` role; admins are promoted out-of-band with `npm run create:admin`.
- **Rate limiting** (`backend/src/middleware/rateLimit.ts`, `backend/src/services/rateLimiter.ts`): an in-memory limiter by default, or `RedisRateLimiter` when `REDIS_URL` is set (so limits are shared across instances). Applied per-route: global `/api` (1200/min), Ask the Match (30/min), plus chat-specific limits enforced in `ChatService` (5 messages/10s, per the README).
- **Predictions**: fans submit a runs bucket (`0-5`/`6-10`/`11+`) for an upcoming over; `SettlementService` (`backend/src/services/settlementService.ts`) scores them transactionally once the over's `OverSettlement` is queued by the simulator, updates the leaderboard, and voids predictions left over from a previous match cycle.

## Deployment topology

- **Build**: a single multi-stage `Dockerfile` builds both the Express/TypeScript backend and the Vite frontend, then copies `backend/dist` and `frontend/dist` into a slim `node:24-slim` runtime image. There's no separate static host.
- **Run**: `render.yaml` deploys this image as **one** Render web service (`numInstances: 1`), with `SIMULATION_INTERVAL_MS=8000` in production, a generated `JWT_SECRET`, and `MONGODB_URI`/`GEMINI_API_KEY`/VAPID keys supplied as secrets. `TRUST_PROXY_HOPS=1` tells Express to trust Render's one reverse-proxy hop for correct client IPs (used by rate limiting).
- **Scaling path that already exists but isn't turned on**: the lease-based simulator ownership, Redis-backed `EventBus`, and MongoDB-backed replay mean a second instance could be added behind a load balancer without code changes — this is covered by `tests/websocket/twoInstances.test.ts` — but production currently runs a single instance.

## Known limitations

(Carried over from `README.md`, still accurate.)

- Commentary first appears as a factual line and is replaced by the AI line a few seconds later.
- If the AI provider is down or out of quota, chat posting returns a retryable 503 and commentary stays factual.
- Voice input depends on the browser. Chrome, Edge and Safari support it; Firefox does not and shows a message instead. Listening to answers works in all of them.
- On iPhone, push notifications work only after the app is added to the home screen.
- There is one match, with id `demo`.
- Ball history is never deleted, so storage grows by roughly 11 to 15 MB a day.
