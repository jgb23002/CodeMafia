# Presentation and demo

Allow 8–10 minutes plus questions. Confirm the schedule and speaking order with the team.

This script was prepared for the in-class MVP presentation and is retained as a
demonstration guide. Role abilities, chat and voice were added afterwards; see the
[README](../README.md) for the final feature set.

## Rehearsal setup

1. Use the HTTPS frontend after hosted verification. For a local rehearsal or backup, follow the [local setup](../README.md#run-locally) and run the API and Vite in separate terminals. Set `CODEMAFIA_PHASE_SECONDS=8,60,20,20,6` in the local API terminal before starting it. The order is sabotage, challenge, discussion, voting and results.
2. Use four separate browser profiles, one per player. Use **Jiya**, **Priyanshi**, **Gabriella** and **Michael** as display names if useful for narration. Show the host's screen and keep the other three visible.
3. Rehearse locally with the [public development fixtures](../backend/data/challenges.json). Keep production puzzle solutions out of slides, recordings and shared notes.

## Proposed speaking order

| Time | Speaker | Demonstration |
|---|---|---|
| 0:00–1:00 | Jiya | Game concept and server-owned timeline from React through FastAPI to PostgreSQL |
| 1:00–2:30 | Priyanshi | Create a room, join from three profiles, reject a fifth seat and start as host |
| 2:30–3:30 | Jiya | Reveal each player's private role and reload one seat |
| 3:30–5:00 | Michael | Mafia sabotage, shared effects and win logic |
| 5:00–6:30 | Gabriella | Challenge walkthrough below |
| 6:30–7:30 | Priyanshi | Discussion and voting, including suspicion-only rounds and private ballots |
| 7:30–8:30 | Jiya | Rejoin a saved seat and highlight [release verification](MVP_VERIFICATION.md) |
| 8:30–9:30 | Michael | Final roles and scores, then reopen the result from Match History |
| 9:30–10:00 | Gabriella | [Contributions and AI use](CONTRIBUTIONS_AND_AI_USE.md) |

For a rehearsed early finish, let the Mafia identify themselves privately to the
group in round three, then have the other three vote for them. This demonstrates
the 3-of-4 majority and final role reveal.

## Challenge walkthrough (CM-14-GA-3)

For the local development demo, start at the first challenge board. Point out the
coding and escape cards and the shared timer. Enter an incorrect answer on CM01
to show the 15-second team penalty and the attempts count. Correct it, have a
teammate solve CM02, and show the shared progress and early advance to discussion.
Explain normalization of case, spacing, numbers and comma-separated lists.

The demo is backed by the [challenge engine tests](../backend/tests/test_challenge_postgres.py),
[answer matching tests](../backend/tests/test_answer_matching.py),
[challenge screen tests](../frontend/src/pages/ChallengePage.test.tsx),
[four-player challenge scenario](../frontend/e2e/challenges.spec.ts) and
[build answer check](../frontend/scripts/check-no-answers.mjs). The
[QA checklist](QA_CHECKLIST.md) records browser findings and fixes.

If the timer runs out, show the closed state and explain the full 120-second
release window. If the API is unreachable, use the offline or recorded backup.

## Backup and rehearsal

- [ ] Complete a timed run with all four speakers.
- [ ] Keep a local recording of a full development game and verify it plays offline.
- [ ] Confirm the backup laptop can run the local game.
- [ ] In a separate frontend terminal, use `VITE_USE_MOCK_API=true VITE_MOCK_BOTS=false npm run dev` for an offline fallback. Use four tabs in one browser profile so they share mock state.
- [ ] Recover a closed tab from **Reconnect to a game → Rejoin as …**.
- [ ] Check CI on `main` and verify the public build before presenting.
