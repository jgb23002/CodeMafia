# Challenge QA checklist (CM-14-GA-2)

Owner: Gabriella. Purpose: cross-browser QA of the challenge phase plus the challenge/reload test.
Log every failure in [QA_ISSUE_LOG.md](QA_ISSUE_LOG.md), fix it or assign it, then re-check.

> **Deployed URL:** none exists yet (deployment is CM-14-MI-1). Until it does, this pass runs on
> a local build. When a public URL exists, repeat sections B and C there and record the URL below.
>
> Gabriella Luciani reported this local Windows 11 pass on `931bc03`, 2026-12-01, using the real backend and PostgreSQL 16. [Setup correction](https://github.com/jgb23002/CodeMafia/commit/926b19bbcaaba2f684b45b9a7bab87c1a328b3fc) · [Browser results](https://github.com/jgb23002/CodeMafia/commit/b99332fa76a5092d1db2a9b4e710b25d3fa42585)

## A. Automated pass (Playwright, real backend + PostgreSQL)

`frontend/e2e/challenges.spec.ts` checks the challenge phase in four browser sessions:
- a teammate's wrong answer cuts the shared timer, and **every** browser shows "−15 s";
- a reload **in the middle of** the challenge phase keeps progress, tries and the timer;
- answers ignore capitals and compare numbers by value (`hello`, `12.0`);
- early close when both challenges are solved;
- no response the browsers receive contains answer keys.

`frontend/e2e/game.spec.ts` (team) covers the lobby, roles, a full round, reload and reconnect.

Run each line from `frontend/` (PowerShell shown; see "Setup" at the end). Tick when it passes.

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

Start the app with demo timings (Setup step 5). Open four windows (e.g. Chrome, Edge,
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
| 2 | After restart | Same round, solved count and tries; the timer continues from the stored deadline | [ ] |

## D. Release blockers

A **release blocker** is anything that stops a player from finishing the challenge phase,
shows an answer key, or puts browsers out of sync. Blockers must be fixed and re-checked
before the demo. Everything else is logged and can wait.

## Setup on a Windows PC (once)

1. **Get the code**, then open the repository root in PowerShell and select the reviewed release.
2. **Database:** in pgAdmin create a database `codemafia_qa`. Then:
   `$env:CODEMAFIA_DATABASE_URL="postgresql://postgres:<your password>@localhost:5432/codemafia_qa"`
3. **Backend:** `python -m venv .venv`, `.venv\Scripts\Activate.ps1`,
   `pip install -r backend\requirements.txt`, then
   `python -m backend.app.db migrate up` and `python -m backend.app.db seed`.
4. **Frontend:** install Node 22 LTS if `node --version` fails, then `cd frontend`, `npm ci`,
   `npx playwright install chromium`. For the automated pass also set
   `$env:CODEMAFIA_PYTHON = (Resolve-Path '..\.venv\Scripts\python.exe').Path`.
   Resolve it in `frontend` so Playwright can start Python from the repository root.
5. **Manual pass:** backend in one window:
   `$env:CODEMAFIA_PHASE_SECONDS="8,60,20,20,6"; python -m uvicorn backend.app.main:create_app --factory`
   and frontend in another: `cd frontend; npm run dev`, then open http://localhost:5173.

If PowerShell blocks `npm`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
