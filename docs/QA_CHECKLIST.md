# QA checklist: how to reproduce the tests

This guide explains how to run the automated suites and the manual and hosted checks.
Results are recorded in the [MVP verification](MVP_VERIFICATION.md). Gabriella Luciani's
Week 14 challenge QA (CM-14-GA-2) is preserved in the
[Windows results](#historical-windows-browser-results) and [issue log](#issue-log).
A manual check counts as passed only once its result is recorded with a date and commit.

## Backend and frontend tests

Follow the [local setup](../README.md#run-locally). Create a disposable PostgreSQL
database ending in `_test`. Run suites that share this database one at a time.

```sh
createdb -h 127.0.0.1 codemafia_test
export CODEMAFIA_ENV=development
export CODEMAFIA_TEST_DATABASE_URL=postgresql://127.0.0.1:5432/codemafia_test
.venv/bin/python -m pytest backend/tests -q
.venv/bin/python -m ruff check backend
.venv/bin/python -m ruff format --check backend
cd frontend
npm test
npm run typecheck
npm run build
```

The backend suite includes concurrency, authorization, rules, persistence and
migrations against real PostgreSQL. The frontend build also checks for bundled
development answers. Disconnect other database clients before running guarded
upgrade tests, which require an exclusive test database connection.

## A. Automated pass (Playwright, real backend + PostgreSQL)

Run this from the repository root on macOS/Linux with the disposable database
above and the standard development deck. Playwright starts its own API on port
18000 and frontend on port 15173. Use [Windows setup](#windows-setup) for PowerShell.

```sh
export CODEMAFIA_ENV=development
export CODEMAFIA_DATABASE_URL=postgresql://127.0.0.1:5432/codemafia_test
export CODEMAFIA_CHALLENGE_TRY_RULE=PER_PLAYER
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m backend.app.db seed-deck DATA_LAB
cd frontend
export CODEMAFIA_PYTHON="$(cd .. && pwd)/.venv/bin/python"
npx playwright install chromium
npm run test:e2e
PW_PUBLIC_BOTS=true npm run test:e2e
PW_ROLE_ABILITIES=true npm run test:e2e
PW_ROOM_COMMUNICATION=true npm run test:e2e
PW_REAL_MEDIA=true npm run test:e2e
```

`frontend/e2e/challenges.spec.ts` checks the challenge phase in four browser sessions:
- a teammate's wrong answer cuts the shared timer, and **every** browser shows "−15 s";
- a reload **in the middle of** the challenge phase keeps progress, tries and the timer;
- answers ignore capitals and compare numbers by value (`hello`, `12.0`);
- early close when both challenges are solved;
- no response contains a private answer-key object or exposes an answer for an open card.

`frontend/e2e/game.spec.ts` covers the lobby, roles, a full round, reload and reconnect.
The [layout scenario](../frontend/e2e/room-layout.spec.ts) covers 11 widths from
320 to 2560 px at 100%, 125%, and 150% CSS zoom. Check native browser zoom and
physical mobile keyboards manually. The solo public scenario completes a bot match,
checks that bots stay out of voice, and reopens the scored results from history.

### Historical Windows browser results

Gabriella reported these Windows 11 results on `931bc03` on December 1, 2026,
using the real backend and PostgreSQL 16. Rows marked *Not run* were not part of that run. Run the PowerShell commands from `frontend/`.
[Setup correction](https://github.com/jgb23002/CodeMafia/commit/926b19bbcaaba2f684b45b9a7bab87c1a328b3fc) · [Browser results](https://github.com/jgb23002/CodeMafia/commit/b99332fa76a5092d1db2a9b4e710b25d3fa42585)

| Browser | Command | Result |
|---|---|---|
| Chromium (CI default) | `npm run test:e2e` | [x] 3/3 passed (1.3 min) |
| Microsoft Edge | `$env:PW_CHANNEL="msedge"; npm run test:e2e` | [x] 3/3 passed (1.3 min) |
| Google Chrome | `$env:PW_CHANNEL="chrome"; npm run test:e2e` | Not run |
| Firefox | `npx playwright install firefox; $env:PW_BROWSER="firefox"; npm run test:e2e` | [x] 3/3 passed (1.5 min) |
| WebKit (Safari's engine) | `npx playwright install webkit; $env:PW_BROWSER="webkit"; npm run test:e2e` | Not run |
| Phone width (Chromium, 360 px) | `$env:PW_VIEWPORT="360x740"; npm run test:e2e` | Not run |

Clear a setting before the next row: `Remove-Item Env:PW_CHANNEL` (or `PW_BROWSER`, `PW_VIEWPORT`).

## B. Manual pass (what a person must look at)

Use the standard development deck and four isolated browser profiles. Create a
private room in one and join from the other three. For a shorter local run, set
`CODEMAFIA_PHASE_SECONDS=8,60,20,20,6` before starting the API. The values are
seconds for Sabotage, Challenge, Discussion, Voting and Results, in that order.

| # | Check | Expected |
|---|---|---|
| 1 | Challenge phase opens | All four show "Challenges" at the same moment; rules line visible |
| 2 | Cards are readable | Coding prompt in a code box; escape prompt readable; no text cut off |
| 3 | Wrong answer (`13` on CM01) | "Not quite — 15 seconds lost." for you; "−15 s" notice in **every** window; timer drops ~15 s everywhere |
| 4 | Answer rule | `hello` solves CM02; `12.0` solves CM01 |
| 5 | Shared progress | "x/10 solved · 8 to escape" matches in every window |
| 6 | Reload mid-round (F5 during Challenges) | Same phase, same solved count, same tries left, timer not reset |
| 7 | Tries run out | After 3 wrong answers, the card locks and says no tries left; a teammate can still answer |
| 8 | Timer reaches 0 | "Time's up", inputs disabled, the game moves to Discussion |
| 9 | Early close | Solving both moves everyone to Discussion before the timer ends |
| 10 | Sabotage: hide clue | Escape prompt hidden ~30 s with a banner, then shown |
| 11 | Sabotage reduces time | The timer is shorter in that round only. With a 60 s base, 30 s are removed. |
| 12 | Layout at 360 px | No sideways scrolling; buttons reachable; timer visible |
| 13 | Answer privacy (DevTools → Network → `challenges`, `answers`) | No `accepted` or `answer_key` fields. An open card has no revealed answer or explanation. |

Run each check in Chrome, Edge, Firefox and at 360 px phone width. Phone width: DevTools → device toolbar (Ctrl+Shift+M) → width 360.

### Optional challenge formats and shared tries

With the local database URL set, run `python -m backend.app.db seed-deck DATA_LAB`
and restart the API. On the home page, choose **Data Lab** under Challenge deck before
creating a private room, and confirm every guest sees "Challenge deck: Data Lab" in the
lobby. Round 1 has a number question with line-numbered code (blank lines are numbered,
long lines wrap under their number) and a multiple-choice escape card. Typing `six` in
the number card shows "Enter a number" and keeps 3 of 3 tries. Submit a malformed answer
through the authenticated answers endpoint and confirm it uses no attempt or time.
Solve one card and confirm that only the resolved card can show the correct answer
and explanation while the phase stays open. Verify **Hide clue** also hides the
escape background, hint and code.

To exercise the proposed rule locally, restart the API with
`CODEMAFIA_CHALLENGE_TRY_RULE=TEAM_SHARED`. Check one attempt per player, two team
attempts for a choice card and three for other cards. While the phase is open,
submit a correct answer through the API for a solved card and check for an
acknowledgment with no additional solve or score. Restore `PER_PLAYER` for the
standard browser suites. [Answer API](../API.md#challenge-formats-and-the-proposed-shared-tries-rule-gabriella-dec-2026)

## C. Restart test (persistence)

| # | Check | Expected |
|---|---|---|
| 1 | During Challenges, stop the backend (Ctrl+C) and start it again | Windows show "Connection lost…" while it's down, then recover |
| 2 | After restart | Solved count and tries persist. The server retains the deadline and catches up if it elapsed during restart. |

### Complete matches and saved results

Use a disposable database and four isolated seats per match. Confirm that votes
in Rounds 1–2 record suspicion and keep all four players active.

| Match | Action | Expected result |
|---|---|---|
| Escape | Solve both challenges in each of Rounds 1–4 | `NON_MAFIA / ESCAPED` on the eighth solve |
| Mafia vote | Eliminate the Mafia with three votes in Round 3 | `NON_MAFIA / MAFIA_ELIMINATED` |
| Round limit | Finish Round 5 without an earlier win | `MAFIA / ROUND_LIMIT` |
| Parity | Eliminate a non-Mafia player in Round 3 and another in Round 4 | `MAFIA / MAFIA_PARITY` |

Confirm the reason, four revealed roles, 100 points per winning player and 10
points per first solve across clients. Restart the backend and reopen each result
from Match History with a saved seat. A seat from another room should be denied.

## Windows setup

1. **Get the code**, then open the repository root in PowerShell and select the reviewed release.
2. **Database** Create a disposable local database named `codemafia_qa_test` in pgAdmin.
   Set `$env:CODEMAFIA_ENV = 'development'` and set `$env:CODEMAFIA_DATABASE_URL`
   to its local connection URI. Copy the [backend example](../.env.example) if
   you prefer to use an ignored root `.env` file for API startup.
3. **Backend:** `python -m venv .venv`, `.venv\Scripts\Activate.ps1`,
   `python -m pip install -r backend\requirements-dev.txt`, then
   `python -m backend.app.db migrate up` and `python -m backend.app.db seed`.
4. **Frontend:** install Node 22 LTS if `node --version` fails, then `cd frontend`, `npm ci`,
   `Copy-Item .env.example .env`, and `npx playwright install chromium`. For the automated pass also set
   `$env:CODEMAFIA_DATABASE_URL` in that PowerShell window along with
   `$env:CODEMAFIA_PYTHON = (Resolve-Path '..\.venv\Scripts\python.exe').Path`.
   Resolve it in `frontend` so Playwright can start Python from the repository root.
5. **Manual pass** Start the backend in one window with
   `$env:CODEMAFIA_PHASE_SECONDS="8,60,20,20,6"; python -m uvicorn backend.app.main:create_app --factory`
   and in another window run `cd frontend` and `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`.
   Open [the local frontend](http://127.0.0.1:5173).

If PowerShell blocks the npm script shim, use `npm.cmd` and `npx.cmd`.

## Issue log

Severity: **Blocker** (stops the challenge phase, leaks an answer key, or desyncs browsers; fix and re-check before release),
**Major** (wrong behavior with a workaround), **Minor** (cosmetic).

| # | Date | Browser / width | Checklist item | What happened | Severity | Cause | Fix (commit/PR) | Re-checked |
|---|---|---|---|---|---|---|---|---|
| 6 | 2026-12-01 | Windows setup | Setup 4 | The automated pass could not start on Windows ("The system cannot find the path specified") | Minor (docs) | The checklist said `CODEMAFIA_PYTHON="..\.venv\Scripts\python.exe"`, but the backend starts from the repo folder, so that path pointed one folder too high | Use the full path (926b19b) | [x] Chromium, Edge and Firefox 3/3 on Windows |
| 5 | 2026-12-01 | Chromium, 360 px | B12 | The new "−15 s" notice made the page 7 px wider than a phone screen for about a second | Minor | Its pulse animation scaled the notice up | Fade-only animation (`penalty-flash` in `components.css`); re-measured: 0 px overflow during and after | [x] Chromium (harness) |
| 4 | 2026-12-01 | All browsers | B2, B12 | PR #24's `components.css` has an unclosed `.rejoin__buttons {` (line 631, commit 831dd4c), so every rule after it (button hover feedback, `.button--xl`, the challenge notice styles) is ignored or nested by the browser | Major | Missing `}` | Added the `}`; brace balance back to 0; notice computed style now red with a tinted background. Recorded against Priyanshi’s PR | [x] Chromium (harness) |
| 3 | 2026-12-01 | All (build check) | B13 / A | **Confirmed:** the December 1 build under test contained all ten development answers (the browser mock is bundled even with the mock flag off or unset), so anyone can read them in DevTools | Blocker | `api/index.ts` read the flag through a variable, and an unset flag was never a constant, so the build couldn't drop the mock | Read `import.meta.env.VITE_USE_MOCK_API` directly, and default the flag to `'false'` in `vite.config.ts`. esbuild stand-in: answers present before, absent after (flag false and unset), present with the mock on (control). `scripts/check-no-answers.mjs` repeats this on the real Vite build after every `npm run build` | [x] esbuild stand-in · [x] Vite (CI, Dec 1: "OK, no answers") |
| 2 | 2026-12-01 | All (team feedback) | B4 | `hello` was rejected for `HELLO`, and `12.0` for `12` (case-sensitive exact match) | Major | Original candidate rule compared text exactly | `backend/app/challenges/matching.py` + mock `canonicalAnswer`; tests in `test_answer_matching.py` | [x] `test_answer_matching.py` passes in the current release |
| 1 | 2026-12-01 | All (code review) | B3 | Only the player who answered wrong was told about the 15 s penalty; teammates just saw the timer jump | Minor | Penalty text lived on the answering card only | Team-wide "−15 s" notice when the shared deadline drops (`ChallengePage.tsx`) | [x] `challenges.spec.ts` checks the notice in every browser |


## Role abilities and room communication

Use the corresponding flags in the [automated pass](#a-automated-pass-playwright-real-backend--postgresql).
In a four-seat room, check visible timer changes and neutral notices for Hacker
and Civilian actions. Test the Hacker’s two options in separate matches. In Round 3,
investigate from the Detective seat, reload and confirm the result remains private.
Verify chat stays in the room across screens, survives refresh and shows the
correct permissions for eliminated players. Exercise block, report and separate
room isolation.

The media scenario opens four independent Chromium contexts. It feeds a Web Audio
waveform into the microphone interface and checks inbound WebRTC audio statistics.
Set `PW_NATIVE_MIC=true` alongside `PW_REAL_MEDIA=true` to use Chromium's built-in
synthetic capture device where the local browser supports it.

## Hosted checks

Run these against the deployed site after each production release and record the
date, commit and results in the release pull request.

**Recorded on December 9, 2026 (commit `0c607ec`).** These are automated checks against
the hosted site. They are separate from the 797 local automated tests.

| Hosted check | Result |
|---|---|
| Classic private room, four scripted seats | 45/45 passed. Deck shown in the lobby, non-host start rejected, four private roles, no roles in the roster, wrong-answer penalty, Mafia-only sabotage, seat resume and duplicate-join rejection, Mafia voted out in round 3, scores and saved results for every seat, results denied without a seat |
| Data Lab private room, four scripted seats | 57/57 passed. DL challenges only, no answer keys in any board, malformed number rejected without using a try, wrong-answer penalty, correct answers, escape at 8 solves in round 4, results and scores |
| Solo public match with bots | 9/9 passed. Classic deck with three labelled bots, five rounds, no answer keys, escape in round 5, saved results with bots labelled |
| Home page in Chromium at 360, 390, 768, 1280 and 1920 px | 11/11 passed. Deck picker shows Classic (default) and Data Lab; no horizontal overflow; `/history` deep link renders |

The steps below were not performed: physical microphones, voice across separate
networks, physical phone keyboards and an API restart during a hosted match.
Use four separate browsers on at least two networks, with physical microphones and
headphones, and at least one physical phone. Test public voice when it is enabled
with the [required relay configuration](DEPLOYMENT.md#online-matchmaking-and-voice).
[Hosted frontend](https://codemafia-web.onrender.com) · [API readiness](https://codemafia-api.onrender.com/health)

1. Create a private room and verify public search cannot enter it. Coordinate
   four public searches and verify they share four seats. Confirm ready, have
   one player leave during countdown, then refill and confirm all four again.
2. Start a private match by code separately and confirm it still requires the host.
3. Open **Text Chat** and **Voice Chat** before starting public and private
   games. Verify a message is delivered and use **Test microphone**. Verify that the
   browser releases the microphone immediately. Let one player decline permission and verify voting remains
   accessible. Use **Join voice** for the others, confirm microphones start muted,
   then have each player unmute and speak in turn. Check every other player hears
   them and sees their speaking state. Try two speakers at once.
4. Test self-mute, individual mute, deafen, a refresh, a short network interruption
   and **Reconnect voice**. Check WebRTC stats for a selected relay candidate in
   relay-only mode. Verify no cross-room audio.
5. Press **Skip Discussion** on every device and verify voting opens only after the
   last one. Verify voice continues into voting and the next round. Use **Skip Vote** on
   one device and verify it is not counted against anyone. In Rounds
   1–2 verify the suspicion-only instructions. Reach Round 3, cast a strict
   majority, and confirm the eliminated player cannot join or hear voice
   and can read but not post in chat. Verify **Leave game** asks first, then stops voice,
   and the seat reconnects.
6. Start a solo public search. Check timed bot arrivals, confirm readiness, and
   finish the game. Verify that bots are labeled in saved results. Repeat with
   four humans joining together and confirm all seats belong to humans.
7. Create a private room with the **Data Lab** deck and confirm every guest sees
   "Challenge deck: Data Lab" and number and multiple-choice cards. Confirm a public
   match still uses Classic challenges.
8. Restart the API from Render during a match and confirm clients reconnect and the
   match resumes. In DevTools, confirm no response contains another player's role, an
   answer key or a token.
9. Continue chatting on the final results screen while an active seat remains in
   the room. Select **Play again** and verify the microphone stops. Verify results
   and same-browser history still open. Confirm that a team-approved
   test report, if submitted, appears for the operator.

Synthetic media in the automated suite covers signaling and audio flow. Physical
microphones, phone keyboards and relay connectivity across networks need the checks above.
