# MVP verification

## Final submission release

[PR #36](https://github.com/jgb23002/CodeMafia/pull/36) was verified locally on December 7–8,
2026, against disposable PostgreSQL databases. Its commit is `f57a8b9` on `main`.

| Check | Result |
|---|---|
| Backend (Pytest, real PostgreSQL) | 483 passed |
| Frontend (Vitest) | 249 passed. TypeScript and production build passed. |
| Playwright | 16 passed: standard 8, public bots 1, role abilities 3, room communication 3, synthetic-audio voice 1 |
| **Total automated tests** | **748 passed** |
| Migrations | 001–011 applied to a fresh database, rolled back to 010 and upgraded again. 10 development challenges seeded. |
| Dependency audits | `pip-audit` found no known vulnerabilities. `npm audit` found 0. |
| Documentation | 124 internal links resolved |
| GitHub Actions | Backend, Frontend and Integration tests passed on the PR and on `main` |
| Production | Frontend HTTP 200. API health `ok` at schema 11. |

The voice scenario uses synthetic audio in Chromium. Physical microphones and audio across
separate networks were outside this run. The [QA checklist](QA_CHECKLIST.md#public-matchmaking-and-voice)
covers those checks and physical mobile input.

## Integrated release

This section records the original release gate. Its counts and limitations apply
to that revision.

[PR #27](https://github.com/jgb23002/CodeMafia/pull/27) merged at `66963e2`. All
three checks passed on the merged commit:
[Backend](https://github.com/jgb23002/CodeMafia/actions/runs/46926491175),
[Frontend](https://github.com/jgb23002/CodeMafia/actions/runs/46926491222), and
[Integration](https://github.com/jgb23002/CodeMafia/actions/runs/46926491335).

Local release verification passed 393 backend tests with PostgreSQL, 218 frontend
tests, type checking, the production build and three Playwright scenarios each
in Chromium, Firefox and WebKit. The four-match check used independent browser
seats and direct local HTTP for selected actions. All four results and scores
remained readable after a backend restart, including from Match History.

The four matches exercised escape at eight solves, Mafia elimination, the round
limit and Mafia parity. See the [complete-match checks](QA_CHECKLIST.md#complete-matches-and-saved-results)
to reproduce them.

## MVP requirements → evidence

| # | Requirement | Evidence |
|---|---|---|
| 1 | Create room, join with code, exactly four players, host-only start | `test_session_api.py`, `test_session_transactions.py`, `lobby.spec.ts` |
| 2 | Exactly one of each secret role; each player sees only their own | `test_private_roles.py`, `test_postgres_private_roles.py`, `game.spec.ts` (four distinct roles, no roles in roster) |
| 3 | Server-owned phases SABOTAGE→CHALLENGE→DISCUSSION→VOTING→ROUND_RESULTS ×5 | `test_round_timeline_follows_server_deadlines`, `test_mafia_wins_when_round_five_ends_without_escape` |
| 4 | Every browser sees the same state; late polls catch up | `test_every_browser_sees_the_same_synchronized_state`, `test_one_late_poll_catches_up_from_persisted_deadlines`, `game.spec.ts` |
| 5 | Concurrency: simultaneous polls/votes apply exactly once | `test_simultaneous_polls_at_a_deadline_apply_one_transition`, `test_concurrent_votes_are_serialized_and_close_voting_once` |
| 6 | Challenges: server-checked answers, 3 tries by default, −15 s penalty, unique solves, 8-of-10 escape | `test_challenges.py`, `test_challenge_postgres.py`, `test_wrong_answers_shorten_the_shared_challenge_deadline` |
| 7 | Sabotage: Mafia only, 1/round, 3/match, REDUCE_TIME and HIDE_CLUE effects, secret during SABOTAGE | `test_sabotage.py`, `test_reduce_time_…`, `test_hide_clue_…`, `test_sabotage_is_limited_to_three_per_match`, `game.spec.ts` |
| 8 | Voting: one immutable vote, no self-votes, majority rule from round 3, ties eliminate nobody | `test_resolve_votes_*`, `test_voting_validation_and_stale_rejection`, `test_rounds_one_and_two_…` |
| 9 | Eliminated players cannot act | `test_eliminated_player_cannot_act_and_mafia_wins_at_parity` |
| 10 | All four win reasons, stored atomically, results reveal roles only at GAME_OVER | `test_matches.py`, `test_results_api.py`, engine win tests, `GamePage.test.tsx` |
| 11 | Reload keeps seat and state; closed tab can rejoin its own seat; no duplicate registration | `game.spec.ts` (reload + close/reopen + "Rejoin as Guest 2"), `lobby.spec.ts`, `GamePage.test.tsx` "Reconnect" |
| 12 | Outdated client state cannot override the server | STALE_STATE tests (answers, votes, sabotage) in backend and `game.spec.ts`; `never rolls back to an older snapshot` |
| 13 | Invalid actions rejected safely with stable codes and no input echo | `test_validation.py`, `test_game_http_contract`, `test_application.py` |
| 14 | Privacy: no tokens, answer keys, others' roles or individual votes in responses | `test_snapshot_never_leaks_…`, `test_board_contract_has_no_private_fields`, `lobby.spec.ts` |
| 15 | Disconnects never pause the game; presence is visible | `test_presence_marks_quiet_players_disconnected_without_pausing` |
| 16 | Data survives restarts / new connections | `test_postgres_session_repository.py`, `test_completed_results_survive_a_new_application_connection` |

## Week 13 integration fixes

- **No round engine existed.** A started game stayed in SABOTAGE forever, so challenges
  could never open in a real game. Added `backend/app/game` (engine, `/game`, `/votes`,
  `/sabotage`) and migration 003.
- **Sabotage validation was not connected to anything** (no endpoint, no persistence or
  effects). Wired `validate_sabotage` into the engine; implemented both effects.
- **Time-zone-dependent deadlines.** The challenge deadline came back in the database
  server's local offset (failed off-CI). Database sessions now run in UTC.
- **`MatchRepository.record_result`** did not clear the phase deadline or bump the state
  version, so polling clients could miss GAME_OVER. Fixed, with a test.
- **The vote and result screens were placeholders.** They are now implemented, and
  `/room/:code/vote` redirects to the integrated game screen.

## Known limits recorded for the original MVP

Single application server and its UTC clock. Ingress rate limits and a retention
policy remain deployment decisions. Discussion uses an external channel. Saved-seat
history works on this browser and administrators can preview or clean up completed
rooms. Hosted smoke testing remains pending.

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
- GitHub: [12 issues, #5–#16](CONTRIBUTIONS_AND_AI_USE.md#week-11-foundation-issue-register)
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

## Post-MVP verification

Public matchmaking and discussion voice extend the original MVP acceptance
criteria. The PostgreSQL regression suite covers concurrent allocation,
cancellation and restart, migration from historical scores, authenticated
signaling and report persistence. The Chromium integration suite exercises
four sessions against the real API.

At the role-ability development milestone ([PR #34](https://github.com/jgb23002/CodeMafia/pull/34)),
473 backend and 249 frontend tests passed locally. The baseline had 450 backend,
245 frontend and nine Chromium scenarios. The [peer feedback verification](PEER_FEEDBACK_IMPLEMENTATION.md#verification-and-performance)
records the earlier comparison and its performance measurements.

### Challenge formats follow-up

Gabriella’s [PR #41](https://github.com/jgb23002/CodeMafia/pull/41) merged on
December 9, 2026 at `173a1bb`. Its Backend, Frontend and Integration checks passed
on the PR. She reported a passing local Windows backend run against PostgreSQL and
test fakes, 256 passing Vitest tests, clean type checking and a passing production
build with its answer scan. The guarded upgrade tests passed 17/17 after closing
pgAdmin. Her browser evidence for this follow-up came from CI.

[Backend tests](../backend/tests/test_challenge_formats.py) cover deck validation,
answer redaction and reveal, hidden clues, invalid formats without a penalty, bot
attempts, both try rules and unique completion. [Frontend tests](../frontend/src/pages/ChallengePage.test.tsx)
cover number and choice inputs, line-numbered code, hints, explanations, and
shared-try and already-solved states. The optional deck and proposed shared-tries
setting are exercised in the [QA guide](QA_CHECKLIST.md#optional-challenge-formats-and-shared-tries).
