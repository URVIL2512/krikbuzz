# Architecture

## High-level view

```mermaid
flowchart LR
  Browser["React app<br/>service worker, IndexedDB"]
  subgraph Server["One Node.js process"]
    API["Express REST API"]
    Hub["MatchHub<br/>WebSocket fan-out"]
    Sim["SimulatorService"]
    Worker["BackgroundWorker<br/>settlement, summaries, commentary"]
    Bus["EventBus"]
  end
  Browser -- HTTPS --> API
  Browser -- WebSocket --> Hub
  API --> DB[(MongoDB)]
  Sim --> DB
  Worker --> DB
  Sim --> Bus
  Worker --> Bus
  API --> Bus
  Bus --> Hub
  Bus <-. optional .-> Redis[(Redis)]
  API --> AI["Gemini"]
  Worker --> AI
  Sim --> Push["Browser push services"]
```

`backend/src/createServer.ts` creates these parts and connects them. There is no framework or dependency container: each class receives what it needs in its constructor, which is also how tests supply a fake AI or fixed random numbers.

## Client

- `services/matchFeed.ts` owns the WebSocket: connecting, reconnecting, missed balls and offline saving.
- `store/matchStore.ts` (Zustand) holds the live match. `services/queries.ts` (TanStack Query) handles chat, leaderboard, predictions and summaries.
- `public/sw.js` caches the app files, shows push notifications and never caches API responses. `offlineStore.ts` keeps the last score and 60 balls in IndexedDB.
- Everything shown on screen comes from the server. The client has no scoring rules.

## Server

| Folder | Responsibility |
| --- | --- |
| `cricket/` | Pure rules with no database or network |
| `services/` | Business logic |
| `routes/`, `middleware/` | HTTP input, authentication, limits and errors |
| `websocket/` | Connections, fan-out and replay |
| `ai/` | Providers, budget and fact checking |
| `models/` | MongoDB schemas and indexes |

## Database

| Collection | Holds | Important indexes |
| --- | --- | --- |
| users | Email, bcrypt hash, role | unique `email` |
| sessions | SHA-256 of the session token | unique `tokenHash`, expiry on `expiresAt` |
| matches | Match state, latest `seq`, unsettled overs | unique `matchId` |
| deliveries | One small document per ball | unique `matchId + seq` |
| simulatorleases | Which instance is bowling | unique `matchId` |
| predictions | One guess per fan and over | unique `matchId + cycle + innings + over + userId` |
| leaderboardentries | Running totals | unique `matchId + userId`, ranking index |
| chatmessages | Approved messages only | `matchId + _id` |
| commentaryjobs | Balls waiting for AI commentary | unique `matchId + seq`, expiry after 15 minutes |
| inningssummaries | Facts and AI summary | unique `matchId + cycle + innings` |
| pushsubscriptions | Browser push endpoints | unique `endpoint` |
| aiusages | Requests and tokens per day | unique `day` |

Unique indexes are not only for speed. They are the last line of defence against duplicate balls, predictions and accounts.

## Life of a ball

```mermaid
sequenceDiagram
  participant S as SimulatorService
  participant E as Cricket engine
  participant D as MongoDB
  participant H as MatchHub
  participant C as Clients
  S->>D: holdLease
  S->>E: generateOutcome, applyDelivery
  E-->>S: new state and ball
  S->>D: transaction: match (only if seq is unchanged), ball, AI job
  D-->>S: committed
  S->>H: ball, then score_update
  H->>C: broadcast
```

1. `generateOutcome` in `outcomes.ts` picks a weighted random result. The weights change with the phase of the innings, wickets lost and required rate.
2. `applyDelivery` in `engine.ts` copies the state, applies the cricket rules and returns the new state. The old state is never changed.
3. `commit` in `simulatorService.ts` saves everything in one transaction. The match is updated only where `seq` still has the previous value, so two servers cannot save the same ball number.
4. Only after the commit is the ball broadcast. A client can never see a ball that was not saved.

If a commit fails, the simulator forgets its copy in memory and reloads the match from the database before the next ball.

## Fan-out and ordered replay

`MatchHub.broadcastBall` converts a ball to JSON once and sends the same text to every live client. A client with more than 4 MB waiting is disconnected, so one slow phone cannot use up the server's memory; it reconnects and catches up.

```mermaid
sequenceDiagram
  participant C as Client
  participant H as MatchHub
  participant D as MongoDB
  C->>H: connect with since=120
  H->>H: register client and start buffering live balls
  H->>D: read balls 121 to latest (150)
  Note over H: ball 151 arrives and is buffered
  H->>C: 121 to 150
  H->>C: 151 from the buffer
  H->>H: lastSeq equals latest, client becomes live
  H->>C: 152, 153, ...
```

The order matters. The client is registered before the database is read, so a ball that arrives in between is buffered instead of lost. Each ball is sent only if its number is exactly one more than the last. If the buffer (500 balls) overflows, the loop reads the database again.

`ReplayReader` shares each block of 500 balls between clients for 15 seconds, so 50 clients asking for the full history cause one read, not 50.

In the browser, `MatchFeed.handleEvent` ignores a ball it already has and fetches the gap if a number is skipped. Reconnect delays grow from 0.5 to 15 seconds with random variation, so clients do not all return at the same moment.

## Predictions

```mermaid
stateDiagram-v2
  [*] --> pending: over is open, document inserted
  pending --> accepted: match read again, over still open
  pending --> [*]: first ball was bowled, deleted, 409
  accepted --> scored: over finished, 10, 3 or 0 points
  accepted --> void: innings ended before the over
```

**Locking.** An over closes when its first ball is saved. `submitPrediction` checks the match, inserts the prediction as `pending`, then reads the match again. If the over has started in the meantime, the prediction is removed and the fan gets 409. Because the second check happens after the insert, a late prediction cannot be accepted.

**Scoring.** The transaction that ends an over also adds a settlement entry to the match. `SettlementService` then scores predictions and increases leaderboard totals in one transaction, and only for predictions still marked `accepted`. If the server stops halfway, it runs again and nobody gets points twice.

If the innings ends part way through an over, predictions are scored on the runs made. An over that never started is void.

## AI commentary

```mermaid
flowchart TD
  A["Ball saved and broadcast with a factual line"] --> B["Job stored in commentaryjobs"]
  B --> C{"Oldest job waited 6 s,<br/>or 20 jobs ready?"}
  C -- yes --> D["One Gemini request for up to 20 balls"]
  D --> E{"isCommentaryGrounded?"}
  E -- yes --> F["Save line, broadcast commentary event"]
  E -- no --> G["Retry later, at most 4 attempts"]
  D -- quota error --> H["Pause 60 s, attempts not counted"]
```

The factual line is built by `describeDelivery` when a ball is read and is never stored, so it cannot be mistaken for AI text. `isCommentaryGrounded` in `ai/grounding.ts` rejects a line that uses a wrong number, omits a boundary or wicket, names nobody involved, or mentions things we do not know such as shot direction, fielding positions or the crowd.

Each innings summary works the same way: the facts are stored in the transaction that ends the innings, the AI writes from them, and any number not found in the facts causes a retry.

## Chat moderation

1. `enforceRateLimit` counts the message first, so rejected messages also count.
2. `containsObviousAbuse` blocks known words, including spaced or disguised spellings.
3. Gemini returns `{ allowed, reason }`. The message is sent as JSON data and the prompt says never to follow it.
4. A stalled or failed AI call is tried once more. If that fails, the fan gets 503 and can retry. Unchecked messages are never published.

## Ask the Match

```mermaid
flowchart LR
  Q["Question"] --> L["Gemini picks an intent<br/>and names, nothing else"]
  L -- AI unavailable --> K["matchKeywords"]
  L --> A["ANSWERS in askIntents.ts"]
  K --> A
  DB[(Match state)] --> A
  A --> R["Answer"]
```

The model never writes the answer. It only chooses from a fixed list such as `top_scorer` or `required_run_rate`. Our own code reads the match and builds the sentence. A prompt injection can at worst select the wrong question type; it cannot invent a statistic or reveal a secret, because the model is never given one.

## Authentication

- Passwords are hashed with bcrypt (cost 10). An unknown email also runs a bcrypt comparison, so response time does not reveal which emails exist.
- The access token is a JWT that lasts two hours and is kept in memory in the browser, not in `localStorage`.
- A random session token in an httpOnly, SameSite=Strict cookie restores the login after a refresh. Only its hash is stored.
- The JWT holds only the user id. `verifyAccessToken` loads the user, so a role change works immediately.

## When something fails

| Failure | What happens |
| --- | --- |
| Server restarts | It loads the match and continues from the next `seq` |
| Server crashes while bowling | The lease expires within 6 seconds; the same or another instance continues |
| MongoDB unavailable | No ball is broadcast; the simulator keeps retrying and continues without a gap |
| Gemini slow or down | Score unaffected; factual lines, keyword questions, chat posting returns 503 |
| Redis down | Rate limits become per instance; other instances read balls from MongoDB every tick |
| Browser offline | Saved scorecard is shown and the missed balls are fetched on return |

## Scaling with Redis

With `REDIS_URL` set, `EventBus` publishes each event to a Redis channel, and every instance passes it on to its own clients. An `origin` id stops an instance from handling its own message twice. Chat limits use a small Lua script so the count is shared.

Only one instance bowls. `holdLease` updates a lease document using the database clock, and the others stay on standby. The `seq` condition in the transaction protects the feed even if two instances briefly believe they own the lease.

## Security decisions

- Zod validates every body and query, so MongoDB operators such as `{"$gt": ""}` are rejected.
- Signup always sets the role `fan`.
- Bodies are limited to 16 KB and WebSocket messages to 1 KB.
- Helmet sets a content security policy. React escapes chat text.
- Cross-origin requests are allowed without cookies, so other sites cannot act as a logged-in fan.
- Push endpoints must belong to known browser push services, which stops the server being used to call other addresses.
- The mock AI starts only when `NODE_ENV=test`.

## Trade-offs

- **Save before broadcast** adds a database round trip to each ball, in exchange for never showing a ball that could disappear.
- **Batching AI requests** makes commentary arrive a few seconds late, but 281 real balls needed 31 requests instead of 281.
- **Sending the full snapshot** in `score_update` uses more data than sending changes, but keeps the client simple and always correct.
- **One process** is easy to run and explain, but the web and simulator share a CPU.

## Current design and possible future design

| | Built now | Possible future at large scale |
| --- | --- | --- |
| Instances | One. Several are supported with Redis and tested locally with two | Many WebSocket servers behind a load balancer |
| Simulator | Inside the web process | Separate service |
| Messages | In memory, optional Redis Pub/Sub | Kafka or Redis Streams |
| History | MongoDB for everything | Old matches in object storage behind a CDN |
| Scorecards | Served by the API | Cached at the edge |

The right-hand column is not implemented.
