# Peer feedback implementation

CodeMafia was presented on December 3, 2026. The team reported 34 evaluations, an
overall average of 4.86/5 and an overall median of 5/5.

| Criterion | Reported score |
| --- | ---: |
| Ease of use | 4.91/5 |
| Functionality | 4.94/5 |
| Design and appearance | 4.85/5 |
| Usefulness | 4.74/5 |
| Features and completeness | 4.88/5 |
| Overall impression | 4.85/5 |

The team supplied aggregate scores and themes. Individual responses were unavailable,
so the figures cannot be attributed or independently recalculated. One Features and
Completeness rating was reported blank (response 32). Evaluators praised the clean
interface, multiplayer play, coding puzzles, bot integration and QR-code access.

## Feedback and improvements

The changes shipped in [PR #32](https://github.com/jgb23002/CodeMafia/pull/32) and
[PR #33](https://github.com/jgb23002/CodeMafia/pull/33), with later refinements in
[#34](https://github.com/jgb23002/CodeMafia/pull/34) and [#35](https://github.com/jgb23002/CodeMafia/pull/35).

| Feedback | Improvement | Status | Verification |
| --- | --- | --- | --- |
| Explain roles, rules, voting and scoring | How to Play with five guided lessons and offline practice against scripted bots | Done | `onboarding.spec.ts` |
| Voice sometimes drops | Microphone selection, clearer retries, ICE restart and **Reconnect voice** | Done | `OnlineModes.test.tsx`, `online.spec.ts`, four-seat synthetic-audio scenario |
| Text alternative to voice | Room chat on every room screen, with unread status, moderation and a mobile dock | Done | `test_chat_and_skips.py`, `test_room_communication.py`, `room-communication.spec.ts` |
| Advance without waiting or choosing someone | Skip Discussion (all active humans) and Skip Vote (abstain); strict majority still required | Done | `test_chat_and_skips.py`, `PeerFeedback.test.tsx`, `feedback.spec.ts` |
| Play with fewer than four people | Public matchmaking fills empty seats with labeled bots | Done (existing) | `test_public_bots.py` (1–4 humans, every win condition), `public-bots.spec.ts` |
| Connect puzzles into an escape story | Named round missions, objectives and recovered-component indicators | Done | `OnlineModes.test.tsx`, `online.spec.ts`, `test_online_modes.py` |
| Shorter, more readable and harder questions | Beginner to Advanced practice exercises, readable code formatting, and an escape-themed development deck. Gabriella's Data Lab deck later added a choosable alternative for private rooms. | Partly done | Production public matches keep the reviewed Classic set |
| Show who solved a challenge | Solve announcements with the solver's avatar and the completed objective | Done | `feedback.spec.ts` (one announcement and one award when two players race) |
| Less clutter on small screens | Grouped controls, settings disclosure, safe areas and touch targets | Done | `layout.spec.ts`, `room-layout.spec.ts` (320–2560 px) |
| Choose an avatar | Six avatars, validated and stored by the server | Done | `test_online_modes.py`, `test_session_api.py`, `onboarding.spec.ts` |
| Name disappears after leaving | The last name, avatar and tutorial preference are remembered in the browser | Done | Manual browser check in PR #33 (leave, rejoin, refresh) |
| Avoid leaving by accident | Leave confirmation with a **Stay in Game** option | Done | `PeerFeedback.test.tsx`, `feedback.spec.ts` |
| Faster loading and steadier connections | Lazy-loaded tutorial; retries after 2, 4 and 8 seconds | Done | `useChat.test.tsx` (retry and backoff) |
| More login options | Reviewed the existing seat tokens and room isolation | Deferred | Accounts are out of scope for the course release |
| Six- or eight-player lobbies | Assessed rule, schema and layout changes | Deferred | Would need a separate, versioned ruleset |

## Verification

| Check | Before (`fc95469`) | After (PR #33) |
| --- | --- | --- |
| Pytest with PostgreSQL 16 | 443 passed | 450 passed |
| Vitest | 242 passed | 245 passed |
| Browser scenarios | 8 Chromium | 9 Chromium, plus 3 Firefox and 3 WebKit layout and onboarding |
| `npm audit` | 0 vulnerabilities | 0 vulnerabilities |

The production entry bundle grew from 87.53 to 90.86 kB gzip, and the tutorial loads
separately at 2.40 kB. Idle chat makes no extra requests. These timings are local and do
not include Render cold starts. Current totals are in the [MVP verification](MVP_VERIFICATION.md#current-release),
and the remaining manual checks are in the [QA checklist](QA_CHECKLIST.md#hosted-checks).
