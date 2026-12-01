# Challenge demo walkthrough (CM-14-GA-3)

Owner: Gabriella. Slot in [DEMO_PLAN.md](DEMO_PLAN.md): **5:00–6:30** (challenges) and **9:30–10:00** (AI use).
Run with the demo timings (`CODEMAFIA_PHASE_SECONDS=8,60,20,20,6`), so the challenge phase lasts 60 s.

## Seeded examples (rounds 1–2)

| Round | Challenge | Type | Correct | Wrong (to show the penalty) |
|---|---|---|---|---|
| 1 | CM01 | Coding | `12` | `13` |
| 1 | CM02 | Escape | `HELLO` | — |
| 2 | CM03 | Coding | `3` | — |
| 2 | CM04 | Escape | `42` | — |

Rest: CM05 `45`, CM06 `264`, CM07 `16`, CM08 `2K7A`, CM09 `1,2,4`, CM10 `BLUE`.
With this branch, capitals, extra spaces and number format don't matter (`hello`, `12.0`).
Before it merges, type answers exactly as shown.

## Script (90 seconds)

| Time | Do | Say |
|---|---|---|
| 5:00 | Point at the challenge panel | "Each round has one coding challenge and one escape puzzle. Every player sees the same two, and the timer is shared." |
| 5:15 | Type `13` into CM01 | "A wrong answer costs the whole team 15 seconds. Every screen shows '−15 s', and the timer drops for everyone. Each player gets 3 tries." |
| 5:40 | Type `12` into CM01 | "Correct, and progress goes to 1 of 10 for everyone. The team needs 8 of 10 to escape." |
| 5:55 | A teammate solves CM02 (`HELLO`) | "Two people solving the same puzzle at once still only counts once. We test that with four simultaneous answers." |
| 6:10 | Phase moves to Discussion | "Both solved, so the challenge phase closes early." |
| 6:20 | — | "The answers never leave the server: the browser only gets the questions, and we test that every website build contains no answers." |

## Test evidence

| Evidence | Where |
|---|---|
| Engine rules: answer checking, 3 tries, −15 s penalty, counted once, 8-of-10 escape | `backend/tests/test_challenges.py`, `test_challenge_postgres.py` |
| Answer rule (capitals, numbers by value, comma lists, all ten keys) | `backend/tests/test_answer_matching.py` |
| Challenge screen (timer, penalty notice, rules line, locking) | `frontend/src/pages/ChallengePage.test.tsx` |
| No answers in the production website | `frontend/scripts/check-no-answers.mjs` (runs in `npm run build`) |
| Four browsers: shared penalty, reload mid-challenge, no answer keys in any response | `frontend/e2e/challenges.spec.ts` |
| Cross-browser checklist and issues found/fixed | [QA_CHECKLIST.md](QA_CHECKLIST.md), [QA_ISSUE_LOG.md](QA_ISSUE_LOG.md) |

## If something goes wrong

| Problem | Do |
|---|---|
| A right answer says "Not quite" | Retype it exactly, capitals included (older build) |
| The timer runs out | "It's 60 s for the demo; in a real game it's 120 s." Show the "Time's up" state |
| The challenge phase never starts | Backend not running, or the round engine (PR #23) isn't merged. Use the mock backup from DEMO_PLAN.md |
| The live demo fails | Play the recorded game and narrate the same points |
