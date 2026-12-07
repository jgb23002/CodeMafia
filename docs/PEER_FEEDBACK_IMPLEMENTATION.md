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

Feedback 32 left Features and Completeness blank, according to the team. The criterion has 33 ratings if this is the only omitted rating. The scores above are the original reported values. Individual scores were unavailable for independent recalculation.

The presentation summary praised the clean interface, technical functionality, multiplayer and educational experience, coding puzzles, bot integration, and QR-code access.

## Feedback themes and implementation

| Feedback type | Reported issue or request | Implementation and decision | Status and evidence |
| --- | --- | --- | --- |
| Usability | Explain roles, rules, voting, scoring and how to start | Prominent How to Play link, five guided lessons, remembered completion or skip, and optional practice with three scripted bots | Implemented and verified in the onboarding browser scenario, including reopening after a skip and retaining completion. Practice makes no room requests or history writes. |
| Reported bug | Voice sometimes drops or fails | Kept authenticated WebRTC and the existing active-match policy. Added microphone input selection, cleanup on input replacement, clearer retry controls and handling for stale ICE candidates | Implemented. Chromium transported synthetic audio among four seats and exercised ICE restart, device switch, mute, deafen, permission denial, reconnect and cleanup. Physical microphones and a hosted relay still need manual verification. |
| Usability and accessibility | Provide a text alternative and a usable mobile composer | Improved existing chat with avatars, clearer read-only or unavailable states, keyboard focus, unread status and a dock that follows the visible viewport. A shared database lock suffices for reading chat. | Implemented. Backend and browser cases cover cross-room rejection, escaped text, message length, rate limits, duplicate handling and persistent history. Real phone keyboard verification is pending. |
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

## Individual feedback traceability

The supplied summary contains aggregate themes. The follow-up announced 34 individual
responses but ended before the response text. Each entry below is reserved for
the original source, so aggregate findings are attributed only to the summary.

| Feedback | Main actionable suggestion | Related improvement | Status | Evidence or reason |
| ---: | --- | --- | --- | --- |
| 1 | — | — | Source entry unavailable | No individual response or export supplied. |
| 2 | — | — | Source entry unavailable | No individual response or export supplied. |
| 3 | — | — | Source entry unavailable | No individual response or export supplied. |
| 4 | — | — | Source entry unavailable | No individual response or export supplied. |
| 5 | — | — | Source entry unavailable | No individual response or export supplied. |
| 6 | — | — | Source entry unavailable | No individual response or export supplied. |
| 7 | — | — | Source entry unavailable | No individual response or export supplied. |
| 8 | — | — | Source entry unavailable | No individual response or export supplied. |
| 9 | — | — | Source entry unavailable | No individual response or export supplied. |
| 10 | — | — | Source entry unavailable | No individual response or export supplied. |
| 11 | — | — | Source entry unavailable | No individual response or export supplied. |
| 12 | — | — | Source entry unavailable | No individual response or export supplied. |
| 13 | — | — | Source entry unavailable | No individual response or export supplied. |
| 14 | — | — | Source entry unavailable | No individual response or export supplied. |
| 15 | — | — | Source entry unavailable | No individual response or export supplied. |
| 16 | — | — | Source entry unavailable | No individual response or export supplied. |
| 17 | — | — | Source entry unavailable | No individual response or export supplied. |
| 18 | — | — | Source entry unavailable | No individual response or export supplied. |
| 19 | — | — | Source entry unavailable | No individual response or export supplied. |
| 20 | — | — | Source entry unavailable | No individual response or export supplied. |
| 21 | — | — | Source entry unavailable | No individual response or export supplied. |
| 22 | — | — | Source entry unavailable | No individual response or export supplied. |
| 23 | — | — | Source entry unavailable | No individual response or export supplied. |
| 24 | — | — | Source entry unavailable | No individual response or export supplied. |
| 25 | — | — | Source entry unavailable | No individual response or export supplied. |
| 26 | — | — | Source entry unavailable | No individual response or export supplied. |
| 27 | — | — | Source entry unavailable | No individual response or export supplied. |
| 28 | — | — | Source entry unavailable | No individual response or export supplied. |
| 29 | — | — | Source entry unavailable | No individual response or export supplied. |
| 30 | — | — | Source entry unavailable | No individual response or export supplied. |
| 31 | — | — | Source entry unavailable | No individual response or export supplied. |
| 32 | — | — | Source entry unavailable | The team confirmed one missing criterion rating. The response text was unavailable. |
| 33 | — | — | Source entry unavailable | No individual response or export supplied. |
| 34 | — | — | Source entry unavailable | No individual response or export supplied. |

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

## Run the feature branch locally

Start local PostgreSQL 16 and use a fresh database. From the repository root, run
the following after switching to `feature/final-peer-feedback-improvements`.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
createdb -h 127.0.0.1 codemafia_feedback_test
export CODEMAFIA_ENV=development CODEMAFIA_RELEASE_CHALLENGES_FILE=
export CODEMAFIA_DATABASE_URL=postgresql://127.0.0.1:5432/codemafia_feedback_test
export CODEMAFIA_CORS_ORIGINS=http://127.0.0.1:5173
export CODEMAFIA_PUBLIC_MATCHMAKING_ENABLED=true CODEMAFIA_PUBLIC_BOTS_ENABLED=true
export CODEMAFIA_VOICE_ENABLED=true CODEMAFIA_VOICE_PUBLIC_ENABLED=false
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed --development-deck escape
.venv/bin/python -m backend.app.db check
.venv/bin/python -m uvicorn backend.app.main:create_app --factory --host 127.0.0.1 --port 8000
```

In a second terminal from the repository root, run the frontend against the
loopback API.

```sh
cd frontend
npm ci
VITE_API_URL=http://127.0.0.1:8000 VITE_USE_MOCK_API=false VITE_MOCK_BOTS=false \
  npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173`. Try How to Play, an offline practice round and a
public match with bots. Use four separate browser profiles to test a private
room, avatars, chat, voice, voting and returning to a saved seat. Use the standard
`seed` command without a deck argument in a separate local database when running
automated browser tests, which expect the standard fixture.

## Deferred options and manual verification

- **Physical voice and mobile.** Test real two-way audio on separate networks, across desktop and phone browsers. Confirm input switching, mute state, mobile keyboard behavior, safe-area placement, reconnect and release of capture when leaving. Public voice requires a verified TURN relay if enabled. Follow the [voice configuration and smoke test](DEPLOYMENT.md#online-matchmaking-and-voice).
- **Tutorial video.** The How to Play route is the place for an optional section once the team has an approved recording, captions and transcript. Add a labelled player with playback initiated by the user and provide the transcript beside it. The current walkthrough requires no external media.
- **Larger lobbies.** Add a versioned ruleset and capacity to sessions, with existing rooms defaulting to classic. Give each proposed 6- and 8-seat mode a separate, feature-flagged matchmaker and bot configuration. Allow multiple Civilians and define per-mode role limits before adding special roles. Set and playtest strict-majority thresholds, Mafia win and parity rules, sabotage budget and puzzle difficulty for each roster size. Validate capacity and role uniqueness in PostgreSQL and keep per-player role data private in API responses. Preserve classic DTOs and reconnect behavior. Build roster, voting and communication layouts for eight seats, then gate release on complete matches at each capacity and role configuration, concurrent admission, bot balance and real multiplayer playtests.
- **Optional identity expansion.** Room-scoped seat credentials already support same-browser reconnect and saved history. Cross-device access would need an opt-in verified credential, explicit seat linking, revocation and a recovery flow. Display names and avatars are public preferences.

## Deployment

After review and merge, use the [guarded existing-service upgrade](DEPLOYMENT.md#upgrade-the-existing-render-services-from-schema-007-or-008-to-009). Migration 009 adds an avatar field with a default and checks preservation of existing data. An installation on schema 007 applies both 008 and 009. Deployment uses the existing Render services, CORS, WebSocket setup, environment variables and private puzzles. Verify the API health check before the frontend rollout and run the hosted smoke tests. Review the restore point before migration and use a schema-compatible build for any rollback.
