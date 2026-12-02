# MVP verification — final integration (Week 13)

Branch `jiya`, built on `main` at 4161fdf (PRs #18 and #22 merged). Local run on
2026-11-30 (macOS, Python 3.11, Node 22, PostgreSQL 16 with a non-UTC server time zone).

## Automated results

| Suite | Command | Result |
|---|---|---|
| Backend unit + real PostgreSQL | `pytest backend/tests -q` | **283 passed**, 0 skipped (1 upstream Starlette deprecation warning) |
| Backend style | `ruff check backend` / `ruff format --check backend` | clean |
| Frontend unit | `npm test` | **180 passed** in 10 files |
| Frontend types + build | `npm run build` | passed |
| Browser, four real Chromium contexts | `npm run test:e2e` | **2 passed** (lobby/roles; full first round), stable over 3 consecutive runs |

Remote CI (Backend, Frontend, Integration workflows) runs on every push to `jiya` and
on the pull request. Record the run links on the PR before merging.

## MVP requirements → evidence

| # | Requirement | Evidence |
|---|---|---|
| 1 | Create room, join with code, exactly four players, host-only start | `test_session_api.py`, `test_session_transactions.py`, `lobby.spec.ts` |
| 2 | Exactly one of each secret role; each player sees only their own | `test_private_roles.py`, `test_postgres_private_roles.py`, `game.spec.ts` (four distinct roles, no roles in roster) |
| 3 | Server-owned phases SABOTAGE→CHALLENGE→DISCUSSION→VOTING→ROUND_RESULTS ×5 | `test_round_timeline_follows_server_deadlines`, `test_mafia_wins_when_round_five_ends_without_escape` |
| 4 | Every browser sees the same state; late polls catch up | `test_every_browser_sees_the_same_synchronized_state`, `test_one_late_poll_catches_up_from_persisted_deadlines`, `game.spec.ts` |
| 5 | Concurrency: simultaneous polls/votes apply exactly once | `test_simultaneous_polls_at_a_deadline_apply_one_transition`, `test_concurrent_votes_are_serialized_and_close_voting_once` |
| 6 | Challenges: server-checked answers, 3 tries, −15 s penalty, unique solves, 8-of-10 escape | `test_challenges.py`, `test_challenge_postgres.py`, `test_wrong_answers_shorten_the_shared_challenge_deadline` |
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

## Bugs found and fixed during integration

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

## Manual checks before the demo

- [ ] Four separate browsers/profiles on the demo machine(s) complete a full game.
- [ ] Phone-width layout of the game screen (no horizontal scroll).
- [ ] Kill and restart the backend mid-round: clients show "Connection lost", then
      resume in the correct phase.
- [ ] Mock mode (`VITE_USE_MOCK_API=true`) runs the backup demo.

## Release candidate regression

The release branch passed 393 backend tests with PostgreSQL and 218 frontend
tests, type checking, the production build and three Playwright scenarios each
in Chromium, Firefox and WebKit. The four-match check used independent browser
seats and direct local HTTP for selected actions. All four results and scores
remained readable after a backend restart, including from Match history.

To repeat the four-match check on a disposable database, use the demo phase
timings and start four separate rooms. Use four isolated browser profiles in
each room. In rounds 1–2, cast suspicion votes with no elimination. Reopen
each completed room from a retained seat after restarting the backend.

| Match | How to finish | Expected result |
|---|---|---|
| Escape | Solve both challenges in rounds 1–4 | Immediate NON_MAFIA / ESCAPED at eight solves |
| Mafia vote | Use three votes to eliminate the Mafia in round 3 | NON_MAFIA / MAFIA_ELIMINATED |
| Round limit | Do not reach eight solves or eliminate the Mafia by the end of round 5 | MAFIA / ROUND_LIMIT |
| Parity | Vote out one non-Mafia player in round 3 and another in round 4 | MAFIA / MAFIA_PARITY |

For each case confirm the winning reason and four roles across all clients.
Check each winner's 100-point bonus and every first solver's 10 points per
challenge. Confirm that a seat from another room cannot read the result.
Hosted and teammate manual checks remain open.

## Known limits (accepted for MVP)

Single application server and its UTC clock. Ingress rate limits and a retention
policy remain deployment decisions. Discussion uses an external channel. Saved-seat
history works on this browser and administrators can preview or clean up completed
rooms. The Week 13 counts above are historical.
