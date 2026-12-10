# MVP verification

This record maps the final functionality to its verification. Results for earlier
revisions are kept below and labeled with their commit.

## Current release

Commit `0c607ec` on `main` (after [PR #43](https://github.com/jgb23002/CodeMafia/pull/43)),
verified locally on December 9, 2026 against disposable PostgreSQL 16 databases.

| Check | Result |
|---|---|
| Backend (Pytest, real PostgreSQL) | 515 passed. Ruff check and format clean. |
| Frontend (Vitest) | 265 passed. Type checking and production build passed; the answer-leak check found no answers. |
| Playwright (Chromium) | 17 passed: default suite 9, public bots 1, role abilities 3, room communication 3, synthetic-audio voice 1 |
| **Total automated tests** | **797 passed** |
| Migrations | 001–012 tested from a fresh database, including rollback and the guarded production upgrade. A rehearsal with the private release file left every existing row unchanged. |
| GitHub Actions | Backend, Frontend and Integration checks passed on the PR and on `main` |
| Dependency audits | Last run at `f57a8b9` (no known vulnerabilities). Dependency files have not changed since. |
| Production | See [current production status](DEPLOYMENT.md#current-production-status) |

Synthetic audio covers browser signaling and audio flow. Physical microphones, audio
across separate networks and phone keyboards need the [hosted checks](QA_CHECKLIST.md#hosted-checks).

## Requirements and verification

"Proposal" rows are the MVP from the team proposal and tracker. "Optional" rows were
listed as optional features in the proposal. "Feedback" rows came from peer evaluations.

| # | Requirement | Source | Automated evidence | Manual or hosted evidence |
|---|---|---|---|---|
| 1 | Create a private room, join by code, exactly four players, host-only start | Proposal | `test_session_api.py`, `test_session_transactions.py`, `lobby.spec.ts` | Week 13 four-browser scenarios (below) |
| 2 | One of each secret role; each player sees only their own | Proposal | `test_private_roles.py`, `test_postgres_private_roles.py`, `game.spec.ts` | Week 12 and 13 browser runs |
| 3 | Five server-owned phases per round, at most five rounds | Proposal | `test_game_engine.py`, `test_game_rules.py` | Week 13 scenarios A3, A5, B2 |
| 4 | Every browser sees the same state; late clients catch up; simultaneous actions apply once | Proposal | `test_game_engine.py` (synchronized state, late poll, simultaneous polls and votes), `game.spec.ts` | — |
| 5 | Coding and escape challenge each round, server-checked answers, three tries, −15 s penalty, 8-of-10 escape | Proposal | `test_challenges.py`, `test_challenge_postgres.py`, `test_answer_matching.py`, `challenges.spec.ts` | Gabriella's [Windows results](QA_CHECKLIST.md#historical-windows-browser-results) |
| 6 | Mafia sabotage: one per round, three per match, reduce time or hide clue | Proposal | `test_sabotage.py`, `test_game_engine.py`, `game.spec.ts` | — |
| 7 | Suspicion-only voting in rounds 1–2, strict majority from round 3, ties eliminate nobody | Proposal | `test_game_rules.py`, `test_game_engine.py` | Week 13 scenarios A4, A6, B1 |
| 8 | Eliminated players cannot act | Proposal | `test_game_rules.py`, `test_game_engine.py` | Week 13 scenario A7 |
| 9 | All four win conditions, stored atomically; roles revealed only at game over | Proposal | `test_matches.py`, `test_results_api.py`, `test_public_bots.py` (every win condition), `GamePage.test.tsx` | Four complete matches at PR #27 (below) |
| 10 | Progress, results and saved match history survive restarts | Proposal | `test_postgres_session_repository.py`, `test_results_api.py`, `MatchHistoryPage.test.tsx`, `public-bots.spec.ts` | Restart check at PR #27 (below) |
| 11 | Reload and rejoin keep the seat; stale clients cannot override the server | Proposal | `game.spec.ts`, `GamePage.test.tsx`, stale-state tests in `test_game_engine.py` | Week 13 scenarios A8, A9 |
| 12 | Privacy and safe errors: no tokens, answer keys, other roles or individual votes in responses | Proposal | `test_validation.py`, `test_application.py`, `test_game_engine.py`, `check-no-answers.mjs`, `challenges.spec.ts` | — |
| 13 | Deployed on the Internet | Course | `/health` readiness check | Hosted matches passed; [production status](DEPLOYMENT.md#current-production-status) |
| 14 | Public matchmaking and bot filling | Feedback | `test_online_modes.py`, `test_public_bots.py`, `online.spec.ts`, `public-bots.spec.ts` | Hosted solo bot match passed |
| 15 | Room chat, whole-match voice, Skip Discussion and Skip Vote, moderation | Optional and feedback | `test_chat_and_skips.py`, `test_room_communication.py`, `test_managed_turn.py`, `room-communication.spec.ts`, real-media scenario | Physical microphones and cross-network voice not tested |
| 16 | Detective, Hacker and Civilian abilities | Optional | `test_role_abilities.py`, `RoleAbilityPanel.test.tsx`, `role-abilities.spec.ts` | — |
| 17 | Tutorial and practice, avatars, remembered names, solve notifications | Feedback | `PeerFeedback.test.tsx`, `HomePage.test.tsx`, `onboarding.spec.ts`, `feedback.spec.ts` | — |
| 18 | Responsive layout from 320 to 2560 px | Feedback | `layout.spec.ts`, `room-layout.spec.ts` | Physical phones not tested |
| 19 | Number and multiple-choice challenges; selectable Data Lab deck for private rooms | Gabriella's follow-up | `test_challenge_formats.py`, `test_challenge_decks.py`, `ChallengePage.test.tsx`, `challenge-decks.spec.ts` | Hosted Classic and Data Lab matches passed |

## Historical release results

These results apply only to the commit named.

| Release | Commit | Result |
|---|---|---|
| Final submission ([PR #36](https://github.com/jgb23002/CodeMafia/pull/36)), Dec 7–8, 2026 | `f57a8b9` | 748 tests: 483 backend, 249 frontend, 16 Playwright. Migrations 001–011 with rollback. `pip-audit` and `npm audit` found no known vulnerabilities. Production API at schema 11. |
| Challenge formats ([PR #41](https://github.com/jgb23002/CodeMafia/pull/41)), Dec 9, 2026 | `173a1bb` | CI passed. Gabriella reported a passing local Windows backend run, 256 Vitest tests, a clean build and 17/17 guarded-upgrade tests. Her browser evidence came from CI. |
| Role abilities ([PR #34](https://github.com/jgb23002/CodeMafia/pull/34)) | — | 473 backend and 249 frontend tests. Earlier peer-feedback figures are in the [peer feedback record](PEER_FEEDBACK_IMPLEMENTATION.md#verification). |
| Integrated release ([PR #27](https://github.com/jgb23002/CodeMafia/pull/27)) | `66963e2` | 393 backend and 218 frontend tests; three Playwright scenarios each in Chromium, Firefox and WebKit. Four complete matches exercised escape, Mafia elimination, the round limit and Mafia parity, and all results and scores were readable after a backend restart. [CI runs](https://github.com/jgb23002/CodeMafia/actions/runs/46926491175) |

The original MVP was limited to a single server, external discussion and same-browser
history. Hosted smoke testing was not recorded at that time.

## Historical coursework verification

### Week 11 foundation

Recorded on November 17, 2026. These results cover the foundation that landed in PR #17.

- Backend: 162 passed, including 34 real PostgreSQL and application tests, with
  zero skips and one upstream Starlette HTTPX test-client deprecation warning.
  Covered distinct-process capacity, partial-write rollback and deferred commit failure.
- Frontend: 94 unit tests passed across five files; 93.72% line coverage.
  TypeScript/production build passed. One real Chromium integration test passed
  with four independent players, refreshed seat, fifth-player rejection and host start.
- Restart smoke: stopped/restarted both the backend process and the disposable
  PostgreSQL instance. Authenticated lobby, four roles, ten challenges and an
  internal match-result fixture remained available afterward.
- Python lint and formatting passed; no production credentials are committed.
- GitHub: [12 issues, #5–#16](CONTRIBUTIONS_AND_AI_USE.md#workflow-reviews-and-ci)
  were assigned to the original owners. The protection recorded at the time
  required the three CI checks, an up-to-date branch, an independent approval
  and resolved conversations. It applied to admins and disabled force-push and deletion.
- Published draft PR: [#17 — Complete Phase 1 foundation, PostgreSQL persistence and integrated lobby](https://github.com/jgb23002/CodeMafia/pull/17).
- All three push workflows passed on implementation commit `0d0abb1`:
  [Backend CI](https://github.com/jgb23002/CodeMafia/actions/runs/44155863386),
  [Frontend CI](https://github.com/jgb23002/CodeMafia/actions/runs/44155863448),
  [Integration CI](https://github.com/jgb23002/CodeMafia/actions/runs/44155863775).

### Week 12 private roles and reconnect

Tasks CM-12-JI-1 through CM-12-JI-3, November 16–22, 2026. Work started from
the foundation merge `7bb206b` and reused the existing role assignments schema.

| Task | Delivered implementation | Verification |
|---|---|---|
| CM-12-JI-1 Secret roles | Existing secure server shuffle retained; authenticated caller-private `/state`; SQL selects only caller role; strict five-field DTO | All four distinct roles, no assignment map/other identities/tokens, auth/cross-room/spoof/failure/game-over boundaries |
| CM-12-JI-2 Role UI | Lobby start routes all clients to live role page; explicit reveal/hide, loading/error/retry; retained-seat resume | Real four-client browser test, mobile layout, role identity binding, refresh preserves role and hides it again |
| CM-12-JI-3 Role tests | Authenticated duplicate joins rejected without changing identity/capacity/roles; refresh never registers; non-host start denied | Unit, PostgreSQL, frontend and browser happy/negative paths; stale/out-of-order credential responses cannot display prior player’s role |

- Backend: 186 passed, including 37 real PostgreSQL/application tests, with the
  disposable database URL set. Zero database tests skipped and one upstream
  Starlette HTTPX test-client deprecation warning.
- Frontend: 121 tests passed in seven files, including identity changes and late-response privacy tests.
- TypeScript and production build: passed.
- Browser integration: passed with four isolated clients, exactly one of each
  private role, mobile layout, refresh/hide/resume, fifth-player rejection, duplicate
  registration prevention and unauthorized-start rejection. The mobile role screen
  was also visually inspected using controlled test data.
- Remote CI: all three workflows passed on implementation commit `1d575c9`:
  [Backend CI](https://github.com/jgb23002/CodeMafia/actions/runs/44166307108),
  [Frontend CI](https://github.com/jgb23002/CodeMafia/actions/runs/44166307053),
  [Integration CI](https://github.com/jgb23002/CodeMafia/actions/runs/44166307016).
  See [PR #22](https://github.com/jgb23002/CodeMafia/pull/22) for the integrated change.

### Week 13 integration regression

Branch `jiya`, built on `main` at 4161fdf (PRs #18 and #22 merged). Local run on
2026-11-30 (macOS, Python 3.11, Node 22, PostgreSQL 16 with a non-UTC server time zone).

| Suite | Command | Result |
|---|---|---|
| Backend unit + real PostgreSQL | `pytest backend/tests -q` | **283 passed**, 0 skipped (1 upstream Starlette deprecation warning) |
| Backend style | `ruff check backend` / `ruff format --check backend` | clean |
| Frontend unit | `npm test` | **180 passed** in 10 files |
| Frontend types + build | `npm run build` | passed |
| Browser, four real Chromium contexts | `npm run test:e2e` | **2 passed** (lobby/roles; full first round), stable over 3 consecutive runs |

### Week 13 integration fixes

- **No round engine existed.** A started game stayed in SABOTAGE forever. Added
  `backend/app/game` (engine, `/game`, `/votes`, `/sabotage`) and migration 003.
- **Sabotage validation was not connected** (no endpoint, persistence or effects).
  Wired it into the engine and implemented both effects.
- **Time-zone-dependent deadlines.** Database sessions now run in UTC.
- **`MatchRepository.record_result`** did not clear the phase deadline or bump the state
  version, so polling clients could miss GAME_OVER. Fixed, with a test.
- **The vote and result screens were placeholders.** They are now implemented.

### Week 13 browser and rules scenarios (Priyanshi)

See [PR #26](https://github.com/jgb23002/CodeMafia/pull/26).

Run on 2026-12-01 against the real stack: FastAPI (`backend.app.main:create_app`) and PostgreSQL 16 (Docker, schema version 3), with the frontend in live mode (`VITE_USE_MOCK_API=false`).

The scenarios used four isolated Chrome sessions. The host played at phone size (360×740) and the three guests at desktop size (1280×800). The phase timers were shortened with `CODEMAFIA_PHASE_SECONDS=3,6,3,25,3`. Every vote went through the UI: pick a player, Cast vote, Confirm vote.

The sessions were driven by a Playwright script rather than clicked by hand. The script checks what each player's screen shows.

#### Browser scenarios (CM-13-PR-1)

| ID | Scenario | Expected | Actual | Result |
|---|---|---|---|---|
| A1 | Lobby → role → game | Host creates, three join, host starts; all land on `/role`, then `/play` via "Continue to game" | As expected | PASS |
| A2 | Private roles | Each player sees only their own role; four different roles | Four different roles, one per player | PASS |
| A3 | Round 1 phases | Sabotage → Challenges → Discussion → Voting on all four screens; the phase track highlights the current phase | As expected | PASS |
| A4 | Suspicion vote (round 1) | Screen says rounds 1–2 never eliminate; confirm, then "Vote locked in"; 3 votes for one player eliminate nobody | As expected | PASS |
| A5 | Round transition | ROUND_RESULTS → next round's SABOTAGE; counter shows "Round 3 of 5" | As expected | PASS |
| A6 | Majority elimination (round 3) | 3 of 4 votes eliminate a player; every screen says so; that player sees "That's you" | As expected | PASS |
| A7 | Eliminated player | Spectator tag; no enabled Submit in Challenges; no vote form in Voting ("can't vote"); keeps watching | 0 Submit buttons, no vote form | PASS |
| A8 | Refresh | Reloading `/play` resumes the same phase and round | As expected | PASS |
| A9 | Reconnect | Close the tab → Home "Rejoin as …" → same seat, still a spectator | As expected (lands on `/role`, then Continue to game) | PASS |
| A10 | Early end (round 4) | 2 of 3 vote out the Mafia → GAME_OVER; everyone goes to results: "The team escaped!", "The team voted out the Mafia.", final round 4/5, all four roles | As expected in that build. The release later corrected the game-over heading. | PASS |
| A11 | Responsive | No horizontal scroll at 360px or 1280px | None | PASS |
| B1 | Ties (rounds 3–4) | 2–2 split → "Nobody reached a majority… Nobody got the 3 of 4 votes needed"; nobody out | As expected | PASS |
| B2 | Round-5 elimination | 3 of 4 vote out a town player in round 5 → GAME_OVER directly (no round 6): "The Mafia wins", round limit, final round 5/5 | As expected | PASS |
| B3 | Round 5 in the final results | Results page names who the final vote eliminated | First run: **not shown** (bug). Fixed in `ResultPage.tsx`; rerun: "Final vote (round 5): … was voted out." plus an "Out" tag | PASS after fix |
| B4 | Responsive | No horizontal scroll at 360px or 1280px | None | PASS |

Also found and fixed while checking B3: on the results page, plain role tags (Detective, Hacker, Civilian) were dark text on a dark background. The base `.tag` style now uses light text.

#### Rules coverage (CM-13-PR-2)

Automated, in `backend/tests/test_game_rules.py`. Run against PostgreSQL: **78 passed**. Jiya's `test_game_engine.py` covers the rest of the engine.

| Rule | Covered by |
|---|---|
| Rounds 1–5 | Pure tables for rounds 1–5; engine tests for rounds 1, 2, 3, 4 and 5 |
| 4 → 3 → 2 active players | `test_four_to_three_to_two_players_ends_at_mafia_parity` (starting at round 3 and at round 4). The second elimination leaves Mafia plus one other, which ends the game on parity. There is no further progression: a 2-player vote can't reach 2 of 2 without self-votes (pure table). |
| Suspicion-only rounds 1–2 | `test_rounds_one_and_two_never_eliminate` (pure) and `…_in_play` (engine) |
| Majority in rounds 3–5 | 3 of 4 (rounds 3, 4, 5), 2 of 3, plus the pure threshold table |
| Ties and too few votes | Pure table; engine: tie, 2 votes, 1 vote, abstain |
| Eliminated players | Can't vote (403 `PLAYER_ELIMINATED`) and can't be voted for (409 `INELIGIBLE_CANDIDATE`); can't answer (Jiya's engine test) |
| Early game end | Mafia voted out in rounds 3, 4 and 5; parity in rounds 4 and 5 |
| Final round | Round-5 elimination ends at the vote with ROUND_LIMIT, and `/results` reports final round 5; parity wins over the round limit in round 5 |

#### Scope and run notes

- Answer validation (case, spacing, numeric equivalence) belongs to Gabriella (#25).
- The Playwright e2e specs (`npm run test:e2e`, 3 specs) passed locally against the same PostgreSQL. The first run of the day had one failure in `challenges.spec.ts` that did not reproduce in three later runs, so it was probably the dev server's cold start.


### Week 14 challenge QA and presentation

Gabriella’s [PR #25](https://github.com/jgb23002/CodeMafia/pull/25) records the
answer-normalization work and challenge QA. Her [Windows browser results](QA_CHECKLIST.md#historical-windows-browser-results)
and [issue log](QA_CHECKLIST.md#issue-log) preserve the local run, fixes and retests.
She prepared the classroom challenge walkthrough (CM-14-GA-3) to demonstrate the
shared wrong-answer penalty, normalized answers, teammate solves and early phase
advancement. Its evidence is in the [PostgreSQL challenge tests](../backend/tests/test_challenge_postgres.py),
[answer-matching tests](../backend/tests/test_answer_matching.py),
[challenge screen tests](../frontend/src/pages/ChallengePage.test.tsx),
[browser scenario](../frontend/e2e/challenges.spec.ts) and
[build check](../frontend/scripts/check-no-answers.mjs).
