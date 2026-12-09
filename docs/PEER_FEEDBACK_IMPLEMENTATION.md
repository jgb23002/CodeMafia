# Peer feedback implementation

CodeMafia was presented on December 3, 2026. The team reported 34 evaluations, an overall average of 4.86/5, and an overall median of 5/5.

| Criterion | Reported score |
| --- | ---: |
| Ease of use | 4.91/5 |
| Functionality | 4.94/5 |
| Design and appearance | 4.85/5 |
| Usefulness | 4.74/5 |
| Features and completeness | 4.88/5 |
| Overall impression | 4.85/5 |

The team supplied aggregate scores and themes. Individual responses were unavailable
for attribution or independent recalculation. The team reported one blank Features
and Completeness rating (response 32).

The presentation summary praised the clean interface, technical functionality, multiplayer and educational experience, coding puzzles, bot integration, and QR-code access.

## Feedback themes and implementation

Room communication and match controls shipped in [PR #32](https://github.com/jgb23002/CodeMafia/pull/32).
The tutorial, avatars, challenge objectives and connection improvements followed in
[PR #33](https://github.com/jgb23002/CodeMafia/pull/33). Later updates added private
role abilities and room-wide moderation, then refined gameplay layout.
[PR #34](https://github.com/jgb23002/CodeMafia/pull/34) · [PR #35](https://github.com/jgb23002/CodeMafia/pull/35)

| Feedback type | Reported issue or request | Implementation and decision | Status and evidence |
| --- | --- | --- | --- |
| Usability | Explain roles, rules, voting, scoring and how to start | Prominent How to Play link, five guided lessons, remembered completion or skip, and optional practice with three scripted bots | Implemented and verified in the onboarding browser scenario, including reopening after a skip and retaining completion. Practice makes no room requests or history writes. |
| Reported bug | Voice sometimes drops or fails | Added microphone input selection, cleanup on input replacement, clearer retries and handling for stale ICE candidates | Implemented. Four Chromium seats exercised synthetic audio, ICE restart, device switch, mute, deafen, permission denial, reconnect and cleanup. |
| Usability and accessibility | Provide a text alternative and a usable mobile composer | Added room chat, then improved it with avatars, clear read-only states, keyboard focus, unread status and a dock that follows the visible viewport | Implemented. Backend and browser cases cover cross-room rejection, escaped text, message length, rate limits, duplicate handling and persistent history. |
| Usability | Let players advance discussion and vote without choosing someone | Kept server-authoritative discussion consensus among active humans and existing abstention. Bots can advance with the game. The server still requires a strict majority for eliminations from round 3. | Already implemented and verified by PostgreSQL and browser cases. |
| Positive feedback and reliability | Keep matches playable with fewer than four humans | Exercised complete games with 1, 2, 3 and 4 humans using the existing matchmaker and authoritative bot engine. Bots remain identified and private rooms keep their existing admission rules. | Already implemented and verified. PostgreSQL tests include automatic fill and all four winning conditions. Chromium completes a solo public match and opens saved results. |
| Feature request | Connect puzzles into an escape sequence | Added named round missions, objectives and recovered component indicators. A new ten-question development deck follows the sequence from System Entry to Final Escape, using the existing two slots per round. | Implemented for objectives and local content. Production puzzles and the fixed shared pair per round remain in use. Rotation of approved competitive challenges is deferred. |
| Feature request | Shorter questions, readable code and harder examples | Added Beginner, Intermediate and Advanced offline exercises, accessible Python formatting and a new development deck with output tracing, XOR, Boolean logic, list filtering and graph traversal. | Partially implemented. Existing competitive players see the same set. The alternate deck has storage, validation and answer-projection tests. |
| Usability | Show who solved a challenge and what it achieved | Extended existing announcements with the solver’s avatar and the completed objective. Progress remains based on unique solves, with the existing first-solve award and winning-side score. | Implemented and verified. Browser clients race two submissions and verify one announcement, one progress increment and one attributed +10 award. |
| Usability | Reduce button clutter and improve small screens | Kept primary phase actions, grouped conversation controls and moved microphone input into a settings disclosure. Added responsive safe areas and touch targets, and clarified leave confirmation. | Implemented. Browser coverage includes 320, 360, 375, 390, 430, 768, 1024, 1440 and 1920px and a 568 × 320 landscape chat drawer. |
| Feature request | Choose a player avatar | Added six local icons with accessible labels. The server validates and stores the selected ID for public and private rooms. Rosters, chat, voting, notifications and results use public avatar data. | Implemented and verified. PostgreSQL tests cover older seats and both admission paths. A second browser sees the first player’s selected avatar. |
| Reported bug | Display name disappears after leaving a game | Prefills the last successfully used name and persists the avatar and tutorial preference separately from room-scoped credentials. | Implemented and verified by leaving a game, rejoining, and refreshing the homepage. |
| Usability | Avoid accidental departure | Kept confirmation and keyboard focus, clarified that leaving closes voice and the saved seat can reconnect, and named the cancel action Stay in Game. | Implemented and verified on a phone-sized browser viewport. |
| Reliability | Faster loading and more stable connections | Lazy-loaded How to Play and retained one game snapshot stream with incremental chat reads. Added retry delays of 2, 4 and 8 seconds for temporary failures and recovery on the online event. | Implemented and measured below. Chat tests verify backoff, terminal authorization failure and send idempotency. |
| Feature request | Offer more authentication options | Reviewed seat tokens, host authority, room/voice isolation, protected history and answer confidentiality using the existing architecture and tests. | Existing controls verified locally. Optional cross-browser seat recovery or account linking is deferred. |
| Feature request | Six- or eight-player lobbies and more roles | Evaluated the required rule, schema and user-interface changes and documented a separate future mode below. | Deferred to preserve the verified classic mode. |

## Verification and performance

| Check | Baseline at `fc95469` | Feature branch |
| --- | --- | --- |
| Pytest with disposable PostgreSQL 16 | 443 passed | 450 passed, including schema 007/008 upgrades to 009, preservation of results and chat, avatar validation and complete mixed-bot matches |
| Vitest | 242 passed | 245 passed, including chat retry, authorization and idempotency |
| Ruff, TypeScript, production build and answer leak check | Passed | Passed |
| npm audit, with and without development dependencies | 0 reported vulnerabilities | 0 reported vulnerabilities, with the existing lockfile |
| Browser coverage | Eight Chromium scenarios passed | Nine Chromium scenarios passed, including four-way audio and a complete solo bot match. Three Firefox and three WebKit layout and onboarding scenarios passed. |

The production entry bundle increased from 87.53 to 90.86 kB gzip. The tutorial
loads separately at 2.40 kB gzip.
Idle chat still makes no additional requests. Backoff limits repeated calls after
a failure. Browser timings here are local and do not measure Render cold starts.

Production retains the approved private puzzle file, shared difficulty and existing
match and score identifiers. Content editors can verify the alternate deck in a
fresh local database before reviewing any private replacements. A live rotation
would need stable versioned challenge IDs, consistent choices across a match,
history compatibility and another review of relative difficulty.

The feedback rehearsal used the escape-themed development deck. The automated
browser suites use the standard fixture. [Development deck setup](../DATABASE.md#setup-migration-and-repeatable-seeds) ·
[Reproducible QA](QA_CHECKLIST.md)

## Deferred options and manual verification

- **Physical voice and mobile.** Real microphones on separate networks, the hosted TURN route and physical phone keyboards still need manual verification. [Hosted QA](QA_CHECKLIST.md#public-matchmaking-and-voice)
- **Tutorial video.** An optional video would require an approved recording, captions and a transcript.
- **Larger lobbies.** Six- and eight-seat modes would need separate matchmaking and capacity rules, role distributions, rebalanced voting and win conditions, larger layouts and multiplayer playtests. The proposed approach versions the ruleset so existing four-seat games and history keep their original rules.
- **Optional identity expansion.** Cross-device access would need opt-in verified identity, explicit seat linking, revocation and recovery.
