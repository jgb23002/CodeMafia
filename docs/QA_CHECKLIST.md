# Challenge QA checklist (CM-14-GA-2)

Owner: Gabriella. Purpose: cross-browser QA of the challenge phase plus the challenge/reload test.
Record failures and retests in the [issue log](#issue-log).

The [deployed site](https://codemafia-web.onrender.com) and [public API health](https://codemafia-api.onrender.com/health)
are available for hosted smoke checks. Use a disposable local database for
the development-answer walkthrough and the API restart test.

> Historical evidence. Gabriella Luciani reported the local Windows 11 results below on
> `931bc03`, 2026-12-01, using the real backend and PostgreSQL 16. [Setup correction](https://github.com/jgb23002/CodeMafia/commit/926b19bbcaaba2f684b45b9a7bab87c1a328b3fc) · [Browser results](https://github.com/jgb23002/CodeMafia/commit/b99332fa76a5092d1db2a9b4e710b25d3fa42585)

## A. Automated pass (Playwright, real backend + PostgreSQL)

On macOS/Linux, run this from the repository root after following the
[local setup](../README.md#run-locally) and creating a disposable `codemafia_test`
database. Use the local URL for that database. Playwright creates rooms on
ports 18000 (API) and 15173 (frontend).

```sh
export CODEMAFIA_ENV=development
export CODEMAFIA_DATABASE_URL=postgresql://127.0.0.1:5432/codemafia_test
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
cd frontend
export CODEMAFIA_PYTHON="$(cd .. && pwd)/.venv/bin/python"
npx playwright install chromium
npm run test:e2e
```

`frontend/e2e/challenges.spec.ts` checks the challenge phase in four browser sessions:
- a teammate's wrong answer cuts the shared timer, and **every** browser shows "−15 s";
- a reload **in the middle of** the challenge phase keeps progress, tries and the timer;
- answers ignore capitals and compare numbers by value (`hello`, `12.0`);
- early close when both challenges are solved;
- no response the browsers receive contains answer keys.

`frontend/e2e/game.spec.ts` (team) covers the lobby, roles, a full round, reload and reconnect.

The table records the Windows run. Commands are shown in PowerShell and run from
`frontend/`. See [Windows setup](#windows-setup) for prerequisites.

| Browser | Command | Result |
|---|---|---|
| Chromium (CI default) | `npm run test:e2e` | [x] 3/3 passed (1.3 min) |
| Microsoft Edge | `$env:PW_CHANNEL="msedge"; npm run test:e2e` | [x] 3/3 passed (1.3 min) |
| Google Chrome | `$env:PW_CHANNEL="chrome"; npm run test:e2e` | [ ] |
| Firefox | `npx playwright install firefox; $env:PW_BROWSER="firefox"; npm run test:e2e` | [x] 3/3 passed (1.5 min) |
| WebKit (Safari's engine) | `npx playwright install webkit; $env:PW_BROWSER="webkit"; npm run test:e2e` | [ ] |
| Phone width (Chromium, 360 px) | `$env:PW_VIEWPORT="360x740"; npm run test:e2e` | [ ] |

Clear a setting before the next row: `Remove-Item Env:PW_CHANNEL` (or `PW_BROWSER`, `PW_VIEWPORT`).

## B. Manual pass (what a person must look at)

For local rehearsals, start the app with the demo timings in the [demo guide](DEMO_PLAN.md). Use the development fixtures for the example answers in rows 3 and 4. Open four windows (e.g. Chrome, Edge,
Firefox, and Chrome Incognito), create a room in one and join from the other three.

| # | Check | Expected | Chrome | Edge | Firefox | Phone 360 px |
|---|---|---|---|---|---|---|
| 1 | Challenge phase opens | All four show "Challenges" at the same moment; rules line visible | [ ] | [ ] | [ ] | [ ] |
| 2 | Cards are readable | Coding prompt in a code box; escape prompt readable; no text cut off | [ ] | [ ] | [ ] | [ ] |
| 3 | Wrong answer (`13` on CM01) | "Not quite — 15 seconds lost." for you; "−15 s" notice in **every** window; timer drops ~15 s everywhere | [ ] | [ ] | [ ] | [ ] |
| 4 | Answer rule | `hello` solves CM02; `12.0` solves CM01 | [ ] | [ ] | [ ] | [ ] |
| 5 | Shared progress | "x/10 solved · 8 to escape" matches in every window | [ ] | [ ] | [ ] | [ ] |
| 6 | Reload mid-round (F5 during Challenges) | Same phase, same solved count, same tries left, timer not reset | [ ] | [ ] | [ ] | [ ] |
| 7 | Tries run out | After 3 wrong answers, the card locks and says no tries left; a teammate can still answer | [ ] | [ ] | [ ] | [ ] |
| 8 | Timer reaches 0 | "Time's up", inputs disabled, the game moves to Discussion | [ ] | [ ] | [ ] | [ ] |
| 9 | Early close | Solving both moves everyone to Discussion before the timer ends | [ ] | [ ] | [ ] | [ ] |
| 10 | Sabotage: hide clue | Escape prompt hidden ~30 s with a banner, then shown | [ ] | [ ] | [ ] | [ ] |
| 11 | Sabotage: reduce time | Banner says 30 s were cut; timer is shorter that round only | [ ] | [ ] | [ ] | [ ] |
| 12 | Layout at 360 px | No sideways scrolling; buttons reachable; timer visible | — | — | — | [ ] |
| 13 | No answer keys (DevTools → Network → `challenges`, `answers`) | Responses show prompts only, never `accepted` / `answer_key` | [ ] | [ ] | [ ] | — |

Phone width: DevTools → device toolbar (Ctrl+Shift+M) → width 360.

## C. Restart test (persistence)

| # | Check | Expected | Result |
|---|---|---|---|
| 1 | During Challenges, stop the backend (Ctrl+C) and start it again | Windows show "Connection lost…" while it's down, then recover | [ ] |
| 2 | After restart | Solved count and tries persist. The server retains the deadline and catches up if it elapsed during restart. | [ ] |

## D. Release blockers

A **release blocker** is anything that stops a player from finishing the challenge phase,
shows an answer key, or puts browsers out of sync. Blockers must be fixed and re-checked
before the demo. Everything else is logged and can wait.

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

Severity: **Blocker** (stops the challenge phase, leaks an answer key, or desyncs browsers),
**Major** (wrong behavior with a workaround), **Minor** (cosmetic).

| # | Date | Browser / width | Checklist item | What happened | Severity | Cause | Fix (commit/PR) | Re-checked |
|---|---|---|---|---|---|---|---|---|
| 6 | 2026-12-01 | Windows setup | Setup 4 | The automated pass could not start on Windows ("The system cannot find the path specified") | Minor (docs) | The checklist said `CODEMAFIA_PYTHON="..\.venv\Scripts\python.exe"`, but the backend starts from the repo folder, so that path pointed one folder too high | Use the full path (926b19b) | [x] Chromium, Edge and Firefox 3/3 on Windows |
| 5 | 2026-12-01 | Chromium, 360 px | B12 | The new "−15 s" notice made the page 7 px wider than a phone screen for about a second | Minor | Its pulse animation scaled the notice up | Fade-only animation (`penalty-flash` in `components.css`); re-measured: 0 px overflow during and after | [x] Chromium (harness) |
| 4 | 2026-12-01 | All browsers | B2, B12 | PR #24's `components.css` has an unclosed `.rejoin__buttons {` (line 631, commit 831dd4c), so every rule after it (button hover feedback, `.button--xl`, the challenge notice styles) is ignored or nested by the browser | Major | Missing `}` | Added the `}`; brace balance back to 0; notice computed style now red with a tinted background. Recorded against Priyanshi’s PR | [x] Chromium (harness) |
| 3 | 2026-12-01 | All (build check) | B13 / A | **Confirmed:** the December 1 build under test contained all ten development answers (the browser mock is bundled even with the mock flag off or unset), so anyone can read them in DevTools | Blocker | `api/index.ts` read the flag through a variable, and an unset flag was never a constant, so the build couldn't drop the mock | Read `import.meta.env.VITE_USE_MOCK_API` directly, and default the flag to `'false'` in `vite.config.ts`. esbuild stand-in: answers present before, absent after (flag false and unset), present with the mock on (control). `scripts/check-no-answers.mjs` repeats this on the real Vite build after every `npm run build` | [x] esbuild stand-in · [x] Vite (CI, Dec 1: "OK, no answers") |
| 2 | 2026-12-01 | All (team feedback) | B4 | `hello` was rejected for `HELLO`, and `12.0` for `12` (case-sensitive exact match) | Major | Original candidate rule compared text exactly | `backend/app/challenges/matching.py` + mock `canonicalAnswer`; tests in `test_answer_matching.py` | [ ] after CI |
| 1 | 2026-12-01 | All (code review) | B3 | Only the player who answered wrong was told about the 15 s penalty; teammates just saw the timer jump | Minor | Penalty text lived on the answering card only | Team-wide "−15 s" notice when the shared deadline drops (`ChallengePage.tsx`) | [ ] after CI |


## Public matchmaking and voice

With the database and Python environment from the [automated pass](#a-automated-pass-playwright-real-backend--postgresql),
run the browser suites from `frontend/`. Run one suite at a time because each
uses the same local ports.

```sh
npm run test:e2e
PW_REAL_MEDIA=true npm run test:e2e
PW_PUBLIC_BOTS=true npm run test:e2e
PW_ROLE_ABILITIES=true npm run test:e2e
PW_ROOM_COMMUNICATION=true npm run test:e2e
```

The media scenario opens four independent Chromium contexts. It feeds a Web Audio
waveform into the microphone interface and checks inbound WebRTC audio statistics.
Set `PW_NATIVE_MIC=true` alongside `PW_REAL_MEDIA=true` to use Chromium's built-in
synthetic capture device where the local browser supports it.

The [gameplay layout scenario](../frontend/e2e/room-layout.spec.ts) covers 11
widths from 320 to 2560 px at 100%, 125%, and 150% CSS zoom. Check native
browser zoom, physical mobile keyboards, and microphones during manual QA.
The solo scenario completes a match, confirms that bots are ready and
stay out of voice, and reopens its scored results from history.

For hosted verification, use four separate browsers on at least two networks,
such as two home connections and cellular. Use headphones and agree to test voice.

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
7. Continue chatting on the final results screen while an active seat remains in
   the room. Select **Play again** and verify the microphone stops. Verify results
   and same-browser history still open. Confirm that a team-approved
   test report, if submitted, appears for the operator. Local or loopback media
   tests do not establish connectivity on hosted networks.
