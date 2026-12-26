# API reference

Base URL locally: `http://localhost:5000`. Bodies and responses are JSON. The match id is always `demo`.

Protected endpoints need `Authorization: Bearer <token>`. Tokens last two hours.

Errors always look like this. Some also include `retryAfterSeconds`, `fields`, `reason` or `predictionTarget`.

```json
{ "error": "Please log in to continue", "code": "authentication_required" }
```

Errors any endpoint can return: 400 `invalid_input` or `bad_request`, 404 `match_not_found` or `not_found`, 429 `rate_limited` with a `Retry-After` header, 500 `internal`. The whole API allows 1200 requests per minute per address.

## Contract endpoints

| Method and path | Login | Success |
| --- | --- | --- |
| GET `/api/health` | No | 200 |
| POST `/api/auth/signup` | No | 201 |
| POST `/api/auth/login` | No | 200 |
| GET `/api/matches` | No | 200 |
| GET `/api/matches/:id/balls?since=N` | No | 200 |
| POST `/api/matches/:id/predictions` | Fan | 201 |
| GET `/api/matches/:id/leaderboard` | No | 200 |
| POST `/api/matches/:id/chat` | Fan | 201 |
| POST `/api/matches/:id/ask` | No | 200 |
| POST `/api/matches/:id/simulate` | Admin | 200 |

### GET /api/health

```bash
curl http://localhost:5000/api/health
```

```json
{ "status": "ok" }
```

### POST /api/auth/signup

`name` is 2 to 40 characters. `password` is at least 8 characters and at most 72 bytes. A `role` in the body is ignored.

```bash
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"fan@example.com","password":"StrongPassword123!","name":"Cricket Fan"}'
```

```json
{
  "token": "<jwt>",
  "user": { "id": "66f1...", "name": "Cricket Fan", "email": "fan@example.com", "role": "fan" }
}
```

Errors: 400, 409 `email_taken`, 429 after 100 signups in 15 minutes from one address. The response also sets the httpOnly `krikbuzz_session` cookie.

### POST /api/auth/login

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"fan@example.com","password":"StrongPassword123!"}'
```

Same response as signup. Errors: 400, 401 `invalid_credentials`, 429 after 20 attempts in 15 minutes for one address and email.

### GET /api/matches

```json
{
  "matches": [
    {
      "id": "demo",
      "title": "India vs Australia, Simulated T20",
      "isSimulated": true,
      "status": "live",
      "teams": [{ "code": "IND", "name": "India" }, { "code": "AUS", "name": "Australia" }],
      "innings": 1,
      "battingTeam": "AUS",
      "score": { "runs": 23, "wickets": 2 },
      "overs": "3.5",
      "target": null,
      "seq": 305,
      "latestSeq": 305,
      "cycle": 2,
      "predictionTarget": { "innings": 1, "over": 5 }
    }
  ]
}
```

`status` is `live`, `innings_break` or `completed`. `cycle` counts matches played one after another.

### GET /api/matches/:id/balls?since=N

Returns every ball with `seq` greater than N, in order. A missing `since` means 0. The response is streamed, so a long history is never cut short.

```bash
curl "http://localhost:5000/api/matches/demo/balls?since=300"
```

```json
{ "balls": [ { "type": "ball", "seq": 301 } ] }
```

Each item has the full `ball` shape shown in the WebSocket section. Errors: 400 when `since` is not a whole number of 0 or more.

### POST /api/matches/:id/predictions

`bucket` is `0-5`, `6-10` or `11+`. Only the over in `predictionTarget` is open.

```bash
curl -X POST http://localhost:5000/api/matches/demo/predictions \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"innings":1,"over":5,"bucket":"6-10"}'
```

```json
{
  "prediction": {
    "id": "66f2...", "cycle": 2, "innings": 1, "over": 5, "bucket": "6-10",
    "status": "accepted", "points": null, "actualRuns": null
  }
}
```

Errors: 400, 401, 409 `already_predicted`, 409 `prediction_locked`, 409 `prediction_not_open`.

### GET /api/matches/:id/leaderboard

Top 50. Ties go to more correct predictions, then fewer attempts.

```json
{
  "leaderboard": [
    { "rank": 1, "userId": "66f1...", "name": "Priya Shah", "points": 20, "correct": 2, "predictions": 3, "accuracy": 66.7 }
  ]
}
```

### POST /api/matches/:id/chat

`text` is 1 to 280 characters.

```bash
curl -X POST http://localhost:5000/api/matches/demo/chat \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"text":"What an over!"}'
```

```json
{
  "message": {
    "id": "66f3...", "matchId": "demo", "userId": "66f1...", "userName": "Cricket Fan",
    "text": "What an over!", "createdAt": "2026-12-26T09:47:00.000Z"
  }
}
```

Errors: 400, 401, 422 `message_blocked` with a `reason`, 429 `rate_limited` after 5 messages in 10 seconds, 503 `moderation_unavailable` with `Retry-After: 10`.

### POST /api/matches/:id/ask

`question` is 2 to 300 characters. Limit: 30 per minute per address.

```bash
curl -X POST http://localhost:5000/api/matches/demo/ask \
  -H "Content-Type: application/json" -d '{"question":"Who is the top scorer?"}'
```

```json
{
  "answer": "Liam Carter is the top scorer with 12 runs from 10 balls.",
  "intent": "top_scorer",
  "understoodBy": "ai"
}
```

`understoodBy` is `keywords` when the AI was unavailable. Questions the match data cannot answer return 200 with a polite refusal and the intent `unsupported`.

### POST /api/matches/:id/simulate

Bowls 1 to 6 balls immediately. An empty body means 1.

```bash
curl -X POST http://localhost:5000/api/matches/demo/simulate \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"balls":1}'
```

```json
{ "ballsPlayed": 1, "latestSeq": 306 }
```

Errors: 401 without a valid token, 403 `admin_required` for fans, 503 `simulator_unavailable` when another instance owns the simulator.

## Additional endpoints used by the app

| Method and path | Login | Purpose |
| --- | --- | --- |
| GET `/api/time` | No | `{ "now": <ms> }`, used to correct clocks in the load test |
| POST `/api/auth/refresh` | Session cookie | New token, or `{ "token": null, "user": null }` |
| POST `/api/auth/logout` | Session cookie | 204, deletes the session |
| GET `/api/auth/me` | Yes | `{ "user": {...} }` |
| GET `/api/matches/:id` | No | `{ "match": <snapshot>, "balls": [last 60] }` |
| GET `/api/matches/:id/feed?before=SEQ&limit=60` | No | Older balls for scrolling, at most 200 |
| GET `/api/matches/:id/summaries` | No | Latest 4 innings summaries |
| GET `/api/matches/:id/predictions/me` | Yes | `{ "predictions": [...], "standing": row or null }` |
| GET `/api/matches/:id/chat?before=ID&limit=40` | No | `{ "messages": [...], "hasMore": true }` |
| GET `/api/push/key` | No | `{ "publicKey": "..." }` |
| POST `/api/push/subscriptions` | No | 201; body is a browser push subscription |
| DELETE `/api/push/subscriptions` | No | 204; body `{ "endpoint": "..." }` |
| GET `/api/admin/metrics` | Admin | Uptime, memory, clients, last ball, AI usage |

Example: `curl "http://localhost:5000/api/matches/demo/feed?before=300&limit=20"`

## WebSocket

`ws://localhost:5000/ws?matchId=demo&since=N`, or `wss://` when hosted. No login is needed.

- With `since`, the server first sends every ball after N in order, then continues live.
- Without `since`, the feed starts with the next ball.
- The client sends nothing. The server pings every 30 seconds.
- The handshake fails with 404 for an unknown match and 400 for an invalid `since`.

Only `ball` events have a top-level `seq`. Other events refer to a ball with `ballSeq`.

```json
{
  "type": "ball", "seq": 301, "matchId": "demo", "cycle": 2, "innings": 1,
  "over": 4, "ball": 2, "runs": 0, "batRuns": 0, "extraRuns": 0, "extraType": null,
  "isWicket": true, "isLegal": true,
  "batsman": "Jack Sullivan", "bowler": "Yash Thakkar",
  "dismissal": { "kind": "caught", "playerOut": "Jack Sullivan", "fielder": "Dev Rathore" },
  "score": 20, "wickets": 2,
  "commentary": "Sullivan departs, caught off Thakkar.", "commentarySource": "ai",
  "timestamp": "2026-12-26T09:58:00.000Z"
}
```

`over` starts at 1, so over 4 ball 2 is shown on a scoreboard as 3.2. `commentarySource` is `ai` or `fallback`.

| Event | Fields besides `type` and `matchId` |
| --- | --- |
| `score_update` | `ballSeq`, `match` (full snapshot) |
| `commentary` | `ballSeq`, `text`, `source` |
| `chat` | `message` |
| `prediction_result` | `cycle`, `innings`, `over`, `actualRuns`, `bucket`, `isVoid` |
| `leaderboard` | `leaderboard` |
| `innings_end` | `cycle`, `innings`, `scoreText` |
| `innings_summary` | `summary` with `summary`, three `highlights` and `source` |
| `match_end` | `result` |
| `match_reset` | `cycle` |

The exact types are in [shared/types.ts](shared/types.ts).
