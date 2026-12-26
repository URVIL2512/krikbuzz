# Requirements checklist

"Local" means tested on the development computer. Production is **not verified** for any item, because the app has not been deployed. Results are in [TEST_REPORT.md](TEST_REPORT.md).

| Requirement | Status | Main files | Tests | Local | Production |
| --- | --- | --- | --- | --- | --- |
| M1 Authentication | Done | `authService.ts`, `authRoutes.ts`, `middleware/auth.ts` | `auth.test.ts`, browser | Verified | Not verified |
| M2 Live feed | Done | `cricket/engine.ts`, `simulatorService.ts`, `deliveryStore.ts` | `engine.test.ts`, `matches.test.ts` | Verified | Not verified |
| M3 Realtime | Done | `matchHub.ts`, `replayReader.ts`, `matchFeed.ts` | `hub.test.ts`, `replay.test.ts`, 50-client test | Verified | Not verified |
| M4 Predictions | Done | `predictionService.ts`, `settlementService.ts` | `predictions.test.ts`, browser | Verified | Not verified |
| M5 Fan chat | Done | `chatService.ts`, `moderationService.ts`, `rateLimiter.ts` | `chatAndAi.test.ts`, browser | Verified with real AI | Not verified |
| M6 AI features | Done | `commentaryService.ts`, `askService.ts`, `askIntents.ts`, `grounding.ts` | `ai.test.ts`, `chatAndAi.test.ts`, `smokeAi.ts` | Verified with real AI | Not verified |
| M7 Product quality | Done | `frontend/src` | Browser tests, screenshots at 14 screen sizes | Verified in Chromium | Not verified |
| G1 Redis scaling | Done | `eventBus.ts`, `rateLimiter.ts`, `simulatorService.ts` | `twoInstances.test.ts` | Verified with two instances | Not planned |
| G2 Innings summary | Done | `summaryService.ts`, `summaryFacts.ts` | `summaryAndPush.test.ts` | Verified with real AI | Not verified |
| B1 Push notifications | Done | `pushService.ts`, `sw.js`, `push.ts` | `summaryAndPush.test.ts` | Server only | Not verified |
| B2 Offline PWA | Done | `sw.js`, `offlineStore.ts`, `manifest.webmanifest` | Browser offline test | Verified in Chromium | Not verified |
| B3 Voice assistant | Done | `useSpeechRecognition.ts`, `useSpeechOutput.ts`, `AssistantPanel.tsx` | Browser test with a simulated microphone and speaker | Not verified with a microphone | Not verified |

## Remaining limitations

- **M2:** ball history is kept forever, so free database storage must be watched.
- **M5, M6:** both depend on Gemini quota. A free key allows only 15 requests a minute.
- **M6:** the AI line replaces the factual line a few seconds after the ball.
- **G1:** the hosted version is planned with one instance, so Redis will not be active there.
- **B1:** iPhones need the app on the home screen.
- **B3:** needs a browser with speech recognition, such as Chrome.
