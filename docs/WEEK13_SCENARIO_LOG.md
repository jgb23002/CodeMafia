# Week 13 scenario log — rules and integration (Priyanshi)

Run on 2026-12-01 against the real stack: FastAPI (`backend.app.main:create_app`) and PostgreSQL 16 (Docker, schema version 3), with the frontend in live mode (`VITE_USE_MOCK_API=false`).

The scenarios used four isolated Chrome sessions. The host played at phone size (360×740) and the three guests at desktop size (1280×800). The phase timers were shortened with `CODEMAFIA_PHASE_SECONDS=3,6,3,25,3`. Every vote went through the UI: pick a player, Cast vote, Confirm vote.

The sessions were driven by a Playwright script rather than clicked by hand. The script checks what each player's screen shows.

## Browser scenarios (CM-13-PR-1)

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
| A10 | Early end (round 4) | 2 of 3 vote out the Mafia → GAME_OVER; everyone goes to results: "The team escaped!", "The team voted out the Mafia.", final round 4/5, all four roles | As expected | PASS |
| A11 | Responsive | No horizontal scroll at 360px or 1280px | None | PASS |
| B1 | Ties (rounds 3–4) | 2–2 split → "Nobody reached a majority… Nobody got the 3 of 4 votes needed"; nobody out | As expected | PASS |
| B2 | Round-5 elimination | 3 of 4 vote out a town player in round 5 → GAME_OVER directly (no round 6): "The Mafia wins", round limit, final round 5/5 | As expected | PASS |
| B3 | Round 5 in the final results | Results page names who the final vote eliminated | First run: **not shown** (bug). Fixed in `ResultPage.tsx`; rerun: "Final vote (round 5): … was voted out." plus an "Out" tag | PASS after fix |
| B4 | Responsive | No horizontal scroll at 360px or 1280px | None | PASS |

Also found and fixed while checking B3: on the results page, plain role tags (Detective, Hacker, Civilian) were dark text on a dark background. The base `.tag` style now uses light text.

## Rules coverage (CM-13-PR-2)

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

## Not covered here

- Answer validation (case, spacing, numeric equivalence) belongs to Gabriella (#25).
- The Playwright e2e specs (`npm run test:e2e`, 3 specs) passed locally against the same PostgreSQL. The first run of the day had one failure in `challenges.spec.ts` that did not reproduce in three later runs, so it was probably the dev server's cold start.
