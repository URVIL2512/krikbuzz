# Deployment

The whole app runs as one Docker container that serves the website, API and WebSocket on one address. These steps use Render and MongoDB Atlas. Prices were read from the providers' own pages on 26 December 2026.

## What you need

| Item | Cost | Notes |
| --- | --- | --- |
| MongoDB Atlas | Free cluster, 0.5 GB | See the storage note below |
| Gemini API key with billing | About $0.20 per hour while someone is watching (estimate) | Free keys allow 15 requests a minute |
| Render web service `0.5c-512mb` | $7 a month | Render's free plan sleeps when idle, which stops the match |
| GitHub repository | Free | Must be public for the submission |
| Redis | Not needed | Only for several instances |

## 1. MongoDB Atlas

1. Create a cluster, in Singapore if you can, so it is close to the server.
2. Under **Database Access**, create a user with read and write access.
3. Under **Network Access**, add `0.0.0.0/0`. The host's address can change, so the strong password is the protection.
4. Choose **Connect**, then **Drivers**, and copy the connection string.
5. Add the database name `krikbuzz` before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster.example.mongodb.net/krikbuzz?retryWrites=true&w=majority`
6. If the password contains characters such as `@` or `/`, URL-encode them.

**Storage.** A ball uses roughly 290 bytes with its indexes when most commentary is skipped, and up to 350 with it. At `SIMULATION_INTERVAL_MS=2200` that is about 11 to 14 MB a day, or 410 to 495 MB over 36 days. The free cluster holds about 512 MB, so check **Metrics** weekly. If it passes 400 MB early, move to a Flex cluster.

## 2. Gemini

1. Create a key at https://aistudio.google.com/apikey.
2. Turn on billing for that project and set a budget alert.
3. Use `gemini-3.5-flash-lite`. In our tests it answered 12 of 12 moderation calls in under 1.5 seconds, while `gemini-3.1-flash-lite` stalled on 4 of 12.

**Cost.** At $0.30 per million input tokens and $2.50 per million output tokens, commentary for every ball all day costs roughly $4 a day. With `AI_IDLE_COMMENTARY=false`, requests are made only while someone is watching. When a viewer arrives, the last 15 minutes are filled in.

**If you stay on the free tier**, set `AI_COMMENTARY_WAIT_MS=12000`. This halves commentary requests and leaves room for chat and questions. Google can also apply a daily limit, so some commentary will stay factual.

`AI_DAILY_REQUEST_LIMIT` is a hard stop inside the app. Commentary may use only 80% of it, so chat moderation keeps working.

## 3. GitHub

Check the author details first, because a public repository shows the email on every commit:

```bash
git log --format="%an <%ae>" | sort -u
```

Create an empty public repository on GitHub, then:

```bash
git remote add origin https://github.com/YOUR_NAME/krikbuzz-live.git
git push -u origin main
```

`.env` is ignored by Git and must never be added.

## 4. Render

1. Choose **New**, then **Blueprint**, and select the repository. Render reads `render.yaml`.
2. Enter the values it asks for:

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | From step 1 |
| `GEMINI_API_KEY` | From step 2 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Copy both from your local `.env` |
| `VAPID_SUBJECT` | `mailto:` and your contact email |

3. `JWT_SECRET` is created by Render. The other values are already in `render.yaml`.
4. Approve the paid plan and deploy.

Keep one instance unless `REDIS_URL` is set. Any other host that runs a Dockerfile, supports WebSockets and does not sleep will also work.

## 5. Verify

```bash
npm run test:contract -- https://YOUR-APP.onrender.com
npm run test:load -- https://YOUR-APP.onrender.com 50 30
```

Run them one after the other. The contract check adds one test account and a few chat messages.

Then check by hand:

- The site opens on a phone and the score moves without a refresh.
- Turning on flight mode shows the saved scorecard, and turning it off catches up.
- **Wicket alerts** can be enabled and a notification arrives.
- In Ask AI, the microphone button sends a spoken question and reads the answer aloud, and Listen reads any answer.
- After a restart from the dashboard, the score continues from the same ball.

As an administrator, open `/api/admin/metrics` and check that `requestIp` is your own public address. If it is not, change `TRUST_PROXY_HOPS`; otherwise all visitors share one rate limit.

## 6. Create the administrator

Sign up on the live site. Then, on your computer with the production `MONGODB_URI` in `.env`:

```bash
npm run create:admin -- you@example.com
```

## Redis (optional)

Create a Redis database in the same region, set `REDIS_URL`, and raise the number of instances. Use `rediss://` if the provider requires TLS. One instance bowls and the others stand by.

## Custom domain (optional)

In Render, open **Settings**, then **Custom Domains**, add the domain and create the DNS record it shows. HTTPS is set up for you and the app needs no change.

## Before 31 January 2027

- Add an uptime monitor on `/api/health`.
- Look at Atlas storage and Gemini spending once a week.
- Do not delete the hosting service, database or API key before the evaluation ends.

## Troubleshooting

| Problem | Check |
| --- | --- |
| Server stops at start with `Invalid environment configuration` | The message names the variable that is wrong |
| `Server could not start` with a MongoDB error | Atlas network access, user, password encoding |
| `Transaction numbers are only allowed on a replica set` | A standalone MongoDB is being used; use Atlas or `npm run dev:db` |
| Chat returns 503 | Gemini key, billing and quota |
| Commentary has no AI mark | Look for `Commentary generation failed` in the logs and its `code` |
| Score does not move | Only one service should use this database; check the logs for `Simulator tick failed` |
| Many visitors get 429 | `TRUST_PROXY_HOPS` |
| Notifications unavailable | All three `VAPID_` variables |
