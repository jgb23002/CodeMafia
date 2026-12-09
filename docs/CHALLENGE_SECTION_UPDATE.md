# Challenge section update (Gabriella, December 2026)

This PR replaces Gabriella's original challenge engine and challenge card with her updated versions. It is built on the current `main` (after #36–#40), and **with the default settings the game, the bots and the live site behave as they do now.**

Full development history and the standalone version with its own tests: https://github.com/gel22008/Agentics_Final_Proj_Redo

## What changes
| Area | Before | After |
|---|---|---|
| Answer types | Free text only | Free text (unchanged default), **multiple choice** (A–D buttons) and **numbers** (compared by value: `6.0` = `6`) |
| Wrong format | Counted as a wrong answer | `six` for a number or `E` for A–D gets a plain message (422 `INVALID_ANSWER`): **no try used, no time lost** |
| Challenge card | Prompt + text box | Optional title, background, **code with line numbers** (blank lines count, for "which line?" questions), hint, and the **explanation + correct answer once the card is solved or closed** |
| Answer keys | Never sent | Still never sent: new fields are allow-listed, and the explanation and correct answer appear only when nobody can answer anymore |
| Try rule | 3 tries per player | **Unchanged by default.** `CODEMAFIA_CHALLENGE_TRY_RULE=TEAM_SHARED` turns on the **PROPOSED** shared team tries (below) |
| Content | CM01–CM10 | **Unchanged.** Gabriella's ten challenges are added as an optional development deck under the same IDs, rounds and kinds |
| Database | — | **No migration.** Formats live in each challenge's private `answer_key`, so the live database, the release checks and the upgrade scripts are untouched |

## PROPOSED: shared team tries (off by default, needs team agreement)
With `TEAM_SHARED`:
- the whole team shares 2 tries on multiple choice and 3 on other questions;
- each player gets 1 try per challenge;
- a correct answer to an already-solved challenge gets a positive reply, but it is never counted twice.

**Why:** with 3 tries per player, four players can simply try A, B, C and D, and the Mafia alone can waste 3 tries (45 s) per challenge. With shared tries the Mafia can waste at most one.

## What touches your code
- **Jiya:** `ChallengeService` gains an optional `try_rule` argument (`main.py` passes the setting). `answer_locked` is unchanged for bots: a bot's wrong guess is still recorded as a wrong answer, and correct bot answers work with letters and numbers. There's one new read method on the challenge storage (`challenge_attempt_counts`), added to the PostgreSQL adapter and the test fake. Config gains one setting. No changes to the round engine, sessions, release scripts or migrations.
- **Priyanshi:** `ChallengePage.tsx`'s card renders the new optional fields and otherwise looks the same. The page, timer, progress, penalty notice and missions are unchanged. New CSS is appended at the end of `components.css`.
- **Michael:** no changes to results or sabotage. HIDE_CLUE also hides the escape card's background, hint and code.

## How to test it (about 10 minutes)
1. **Automated:** `pytest -q` (new: `backend/tests/test_challenge_formats.py`) and `cd frontend; npm test` (new tests at the end of `ChallengePage.test.tsx`). Every existing test should still pass.
2. **The default game is unchanged:** play a round as usual; CM01–CM10 work exactly as before.
3. **See the new formats** on a disposable `_test` database:
   ```powershell
   python -m backend.app.db seed --development-deck gabriella
   $env:CODEMAFIA_CHALLENGE_TRY_RULE="TEAM_SHARED"   # optional: the proposed rule
   ```
   Round 1 then shows a number question with line-numbered code (answer `6`) and a multiple-choice escape puzzle (answer `B`).

## Test evidence
- Backend unit tests for formats and both try rules: `test_challenge_formats.py` (deck validity, allow-listed board, reveal-on-close, HIDE_CLUE, wrong-format 422 without a try or penalty, bots, default rule unchanged, plain text unchanged, shared rule: 1 per player, 2/3 team tries, already-solved never counted, setting validation).
- Frontend: multiple choice, number input, line-numbered code, hint, closed-card explanation, shared-tries text and the already-solved reply.
