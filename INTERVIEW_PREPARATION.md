# Interview preparation

Open the files as you read. If you can explain the seven files below, you can answer most questions.

| File | Why it matters |
| --- | --- |
| `backend/src/createServer.ts` | Shows how everything is connected |
| `backend/src/cricket/engine.ts` | `applyDelivery` holds the cricket rules |
| `backend/src/services/simulatorService.ts` | `playBall` and `commit` |
| `backend/src/websocket/matchHub.ts` | `broadcastBall` and `replay` |
| `backend/src/services/predictionService.ts` | `submitPrediction` |
| `backend/src/services/commentaryService.ts` | AI queue |
| `backend/src/services/askService.ts` | Grounded answers |

## Two-minute introduction

"Krikbuzz Live is a real-time match centre for a simulated T20. A new ball is bowled about every two seconds, all day, and every connected fan sees it within a second. Fans can predict the runs in the next over, chat, and ask questions about the match by typing or speaking.

It is a MERN application in TypeScript. One Node.js process serves the React app, the REST API and a native WebSocket. The match is stored in MongoDB.

The most important rule is: save first, then broadcast. Every ball gets the next sequence number and is saved in a transaction. If your phone loses its connection, it returns with the last number it saw, and the server sends exactly the balls you missed, in order.

I use Gemini for four things: commentary, chat moderation, understanding questions, and innings summaries. The AI never delays the score and never supplies a statistic. For questions, it only chooses the type of question, and my code calculates the answer from the database.

I tested it with 50 clients. No ball was missing, repeated or out of order, and each arrived in under a second."

## Twenty-minute walkthrough

| Minutes | Show | Say |
| --- | --- | --- |
| 0 to 2 | Live app | The introduction above |
| 2 to 4 | `createServer.ts` | Each part is a class; dependencies are passed in |
| 4 to 7 | `engine.ts`, `applyDelivery` | Pure function: old state and outcome in, new state out |
| 7 to 10 | `simulatorService.ts`, `commit` | Transaction, `seq` condition, then publish |
| 10 to 13 | `matchHub.ts`, `replay` | Buffer first, read second, then go live. Switch Wi-Fi off and on |
| 13 to 15 | `predictionService.ts` | Insert, check again, accept or delete |
| 15 to 18 | `commentaryService.ts`, `askService.ts` | Queue, grounding, intents. Ask a Hinglish question |
| 18 to 19 | `loadTest.ts` | How latency is measured |
| 19 to 20 | Limits | Storage growth, one process, what you would improve |

## The 40 main questions

**1. Explain the overall architecture.**
React talks to one Node.js server using REST for actions and a WebSocket for live updates. A simulator inside the server creates balls and saves them in MongoDB. A background worker adds AI commentary, scores predictions and writes summaries. `createServer.ts` connects these parts.

**2. Why did you choose MERN?**
One language, TypeScript, covers the client and server. Both import the same types from `shared/types.ts`, so an event cannot have two different shapes. Node.js suits many open connections that mostly wait. A match is a nested object, which fits a MongoDB document.

**3. Why native WebSocket?**
The contract asks for a plain `/ws` address, and Socket.IO uses its own protocol that a normal WebSocket client cannot read. I wrote the reconnect and replay parts myself, which also gives me exact control over ordering.

**4. How is a ball generated?**
`generateOutcome` in `outcomes.ts` makes a weighted random choice. Singles and dots are common, sixes are rarer. Weights change in the last overs, for tail-end batters and with the required rate. `applyDelivery` then applies the result.

**5. How is every ball stored?**
As one document in `deliveries`. Players are stored as numbers from 0 to 10 to save space, and `toBallEvent` turns them back into names. The match document, ball and AI job are saved in the same transaction by `commit`.

**6. How is a sequence number generated?**
It is the match's current `seq` plus one. It continues across innings, matches and restarts because it is stored in the database, not only in memory.

**7. How do you guarantee uniqueness?**
Two ways. The transaction updates the match only where `seq` still equals the previous value. There is also a unique index on `matchId` and `seq`, so MongoDB refuses a duplicate even if my code has a bug.

**8. How do reconnecting users receive missed balls?**
`MatchFeed.openSocket` sends the last number it has as `since`. `MatchHub.replay` sends every later ball in order, then switches the client to live.

**9. What if a ball arrives during replay?**
The client is registered before the database is read, and new balls go into its buffer. After the stored balls are sent, the buffer is sent, skipping any already covered. The client becomes live only when its `lastSeq` equals the server's.

**10. How do you prevent duplicate deliveries?**
The server sends a buffered ball only if it is exactly `lastSeq + 1`. The browser ignores any number it already has. The database has the unique index.

**11. How do you calculate overs?**
I store only the count of legal balls. `formatOvers` divides by 6: the whole part is overs and the remainder is balls. So 63 legal balls is 10.3.

**12. Why is 10.3 overs not 10.3 in decimal?**
The .3 means three balls out of six, so it is 10.5 overs. Run rate must use balls: `runs * 6 / legalBalls`. Dividing by 10.3 gives a wrong answer.

**13. What happens on a no-ball?**
One extra run is added, plus any runs off the bat. It does not count as a legal ball, so the over needs another. It counts as a ball faced by the batter and gives a free hit, on which only a run out is possible. The free hit stays if the next ball is a wide.

**14. How do you prevent duplicate predictions?**
A unique index on match, cycle, innings, over and user. If two requests arrive together, MongoDB accepts one and the other gets 409.

**15. How do you lock predictions?**
`getPredictionTarget` returns the only open over. When the first ball of that over is saved, the target moves to the next over. The browser's opinion is never trusted.

**16. How do you prevent race conditions?**
`submitPrediction` inserts the prediction as `pending`, then reads the match again. If the over has started, it deletes the prediction and returns 409. Checking after the insert means a late one cannot get through. A test sends 12 predictions while the first ball is being bowled.

**17. How do you prevent points being awarded twice?**
`scoreBatch` changes a prediction from `accepted` to `scored` and adds points in the same transaction. A second run finds nothing marked `accepted`.

**18. How does the leaderboard update?**
Totals are kept in their own collection and increased with `$inc`. After scoring, the top 50 are sent as a `leaderboard` event, so the page changes without a refresh.

**19. How is chat rate limiting implemented?**
A sliding window. `MemoryRateLimiter` keeps the times of recent messages, and a sixth within 10 seconds gets 429. With Redis, the same logic runs in a Lua script so all servers share the count.

**20. How does AI moderation work?**
First a fast local filter blocks obvious abuse, including Hindi and Hinglish words and disguised spellings. Then Gemini returns `allowed` and `reason` as JSON. Blocked messages return 422 and are neither stored nor broadcast.

**21. What if Gemini is unavailable?**
The match continues. Commentary stays as a factual line and jobs are retried. Questions are matched with keywords. Chat returns 503 and asks the fan to retry, because publishing unchecked messages would be unsafe.

**22. How does commentary stay non-blocking?**
The ball is broadcast before any AI call. The commentary job is saved with the ball, and `BackgroundWorker` handles it separately. The line arrives later as a `commentary` event.

**23. How do you stop the AI inventing statistics?**
For questions, the AI never writes the answer; the functions in `askIntents.ts` do. For commentary, `isCommentaryGrounded` rejects wrong numbers, missing names and unknown details such as shot direction. For summaries, every number must exist in the facts.

**24. How do you prevent prompt injection?**
User text is sent as a JSON field, and the prompt says it is untrusted. More important is limiting the damage: the output must match a fixed schema, and the model has no secrets or tools. An attack on Ask can only choose a wrong question type. No filter is perfect, so I designed for that.

**25. How does JWT authentication work?**
Login returns a signed token that lasts two hours. The browser keeps it in memory and sends it in the `Authorization` header. A separate httpOnly cookie holds a random session token that gets a new JWT after a refresh.

**26. How are passwords protected?**
With bcrypt, cost 10, which is slow on purpose and adds a random salt. The hash is excluded from normal queries and is never in a response.

**27. How is admin access enforced?**
`requireAuth` checks the token and loads the user from the database. `requireAdmin` checks the role. Signup always writes `fan`. Only the `createAdmin` script can promote an account.

**28. Why use indexes?**
Without one, MongoDB reads every ball to find those after a number. With `matchId + seq` it goes straight there, already sorted. Unique indexes also enforce rules, and expiry indexes delete old sessions and jobs.

**29. Why use transactions?**
A ball changes several documents. If the server stopped between them, the score and history could disagree. A transaction saves all or nothing. It requires a replica set, which Atlas provides.

**30. What happens when the backend restarts?**
It loads the match and continues from the next number. Browsers reconnect with their last number. I killed the process and checked that the history had no gap.

**31. What if MongoDB is unavailable?**
No ball is broadcast, because it cannot be saved. The simulator keeps trying and reloads the match before the next ball. `databaseOutage.test.ts` cuts the connection and confirms there is no gap afterwards.

**32. How did you test 50 clients?**
`scripts/loadTest.ts` opens 50 WebSockets and checks that each receives every number once and in order. Against real Atlas, the slowest delivery was 143.5 ms and nothing was missing.

**33. How did you measure latency?**
Each ball has a server timestamp, and the client subtracts it from its receive time. Clocks differ between computers, so the script first calls `/api/time` 15 times, takes the fastest reply and corrects the difference. The result includes the database save.

**34. What breaks first at 100,000 users?**
Sending. Each ball and score update would be written to 100,000 sockets from one CPU thread. The server also refuses more than 10,000 connections. I would run many WebSocket servers and send smaller updates.

**35. How would you scale WebSocket servers horizontally?**
Set `REDIS_URL` and run more instances behind a load balancer. This part exists and is tested with two instances. Any instance can replay from MongoDB, so a client can reconnect to a different one.

**36. Why is Redis Pub/Sub useful?**
A fan may be connected to server B while the ball is bowled on server A. `EventBus.publish` sends the event through Redis so B can forward it. Pub/Sub can lose messages, so MongoDB is still the source of truth and `syncTo` fills gaps.

**37. How do you prevent multiple simulators?**
A lease document with an owner and a six-second limit. `holdLease` renews it before each ball using the database clock. If the owner dies, another server takes over. The `seq` condition protects the data even if two think they are the owner.

**38. How does the offline app work?**
The service worker `sw.js` caches the app files. `offlineStore.ts` saves the last score and 60 balls in IndexedDB. Offline, the app opens and shows when the score was saved. On return, it fetches what was missed.

**39. How do push notifications work?**
The browser creates a subscription and the server stores it. On a wicket, `notifyWicket` sends a message signed with VAPID keys to the browser's push service, which wakes the service worker. Subscriptions that return 404 or 410 are deleted.

**40. What would you improve with more time?**
Archive old matches, move the simulator to its own service, send only changes instead of the full score, support several matches, and add password reset. None of these is built yet.

## Likely follow-up questions

**41. Why is there a `cycle` field?** Matches repeat. The cycle separates over 5 of this match from over 5 of the next.

**42. What if the innings ends in the middle of an over?** Predictions for that over are scored on the runs made. The over that never started is void and gives no points.

**43. Why send the full score after each ball?** It is simple and corrects any mistake in the browser. The cost is more data, which I would reduce at larger scale.

**44. What happens to a very slow client?** If more than 4 MB is waiting for it, the server disconnects it. It reconnects and replays.

**45. Why send commentary in batches?** Cost and limits. In a real test, 281 balls needed 31 requests.

**46. Why change the Gemini model?** The first one stalled on 4 of 12 moderation calls. The replacement answered all 12, so chat became reliable.

**47. Why not keep the token in `localStorage`?** Any script running on the page could read it. Memory plus an httpOnly cookie is safer.

**48. How do you test randomness?** The engine receives its random function as a parameter. Tests pass fixed values, for example to force a six.

**49. How does voice input work?** The browser's speech recognition turns speech into text, and the text goes to the same Ask endpoint as soon as the user stops speaking. The browser's speech synthesis then reads the answer aloud. The server has no audio code.

**50. Did you use AI to build this?** Answer honestly. Say what the AI tool did and what you checked, then show that you understand the code by changing something small.

## Practise these changes

1. Change the points for a neighbouring bucket in `rules.ts` and see which unit test fails.
2. Add a new Ask intent, for example the highest-scoring over.
3. Stop the server for ten seconds while the page is open, start it again, and explain each step you see.
