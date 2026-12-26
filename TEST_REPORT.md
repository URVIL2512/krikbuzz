# Test report

All results are from 26 December 2026 on a Windows 11 computer with Node.js 24. **Nothing has been tested on a hosted server yet.**

## Automated tests

Final full run, finished 10:14 UTC. The browser suite was run again after the later responsive changes.

| Suite | Passed | Covers |
| --- | --- | --- |
| Unit | 70 of 70 | Cricket rules, 40 complete simulated matches, scoring, fact checking, abuse filter |
| Integration | 69 of 69 | Accounts, API, predictions, chat, AI failures, summaries, push, database outage |
| WebSocket | 15 of 15 | Fan-out, replay, restart, two instances with real Redis |
| Browser | 20 of 20 | Ten journeys on desktop and mobile Chromium, including a spoken question with a simulated microphone, screens from 280 to 2560 px and rotated phones |

TypeScript and ESLint reported no problems. `npm audit --omit=dev` found 0 vulnerabilities. A fresh clone installed with `npm ci`, built, and passed the unit tests.

Automated tests use a fake AI so that results are repeatable. The real AI was tested separately, as described below.

## 50 WebSocket clients

`scripts/loadTest.ts` opens 50 connections. For each ball it compares the time the server created it with the time each client received it, after correcting for clock differences.

| | Local database | Real Atlas and Gemini |
| --- | --- | --- |
| Finished (UTC) | 10:11:49 | 09:47:29 |
| Samples | 1250 | 1250 |
| Missing, duplicate, out of order | 0, 0, 0 | 0, 0, 0 |
| Average | 50.7 ms | 117.2 ms |
| 95th percentile | 78 ms | 139.5 ms |
| Slowest | 628 ms | 143.5 ms |

Both used the compiled production build. The slowest local result came from one ball out of 25 that reached all clients late. It is below the 1 second limit. The clients and server ran on the same computer, so internet delay is not included.

## Contract check with real services

`scripts/checkContract.ts` ran against the production build with a real Atlas cluster and real Gemini. **All 25 checks passed**, including:

- Exact health response, signup, login and refused admin role
- Replay from `since`, then live balls, with a longest gap of 2017 ms
- 18 AI commentary lines in 15 seconds
- A second prediction refused with 409
- Abusive chat refused with 422 and absent from the history; the sixth message refused with 429
- 401 and 403 on the admin endpoint

This is the 10:17 UTC run with the final model, `gemini-3.5-flash-lite`. An earlier run with `gemini-3.1-flash-lite` also passed.

In that earlier run the server was then killed without warning at ball 31 and restarted. The history was complete, from ball 1 to 38.

## Real AI results

- `npm run smoke:ai` with the final model: 17 of 17 checks passed, including two prompt injection attempts.
- 277 of 281 balls received accepted AI commentary, using 31 requests across both models.
- Both innings summaries of a finished match were written by the AI and passed the number check.
- English, Hindi and Hinglish messages were classified correctly.
- `Kitne wicket gir gaye?` was understood and answered correctly.

## Problems found and fixed

| Problem | Fix |
| --- | --- |
| 50 clients requesting a long history froze the server for 17 seconds | Shared reads and small batches; longest pause now 145 ms with 40,000 balls each |
| `gemini-3.1-flash-lite` stalled on 4 of 12 moderation calls | Changed to `gemini-3.5-flash-lite`, 12 of 12 answered; added one retry |
| Late AI commentary was missing for clients using cached history | Cache now expires after 15 seconds, with a test |
| Leaderboard was unreachable on small phones, and Ask was covered on rotated phones | Header and bar sizes adapt to the screen, with a test |
| "Reconnecting" appeared briefly on normal page loads | Shown only after 2.5 seconds |
| Scorecard was not available offline until a later update | Saved as soon as the match loads |

## Not tested

- A hosted server, real internet delay, or HTTPS
- Push notifications on a real phone (sending is tested with a fake push service)
- Speaking into a real microphone
- Safari, Firefox and real iPhones
- The Docker image, because Docker is not installed on this computer
- Continuous running for several days
- More than 50 clients watching live
