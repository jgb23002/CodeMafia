# Candidate MVP decisions and human sign-off

Updated 2026-11-30, America/New_York. These are the concrete candidate rules, now
implemented end to end on `jiya`. Implementation is not approval: each member's
agreement must be recorded below by that member. No approval is inferred here.

## Implemented Phase 1 defaults

- Four identities per room, including the host; only the host starts at exactly four.
- Exactly one MAFIA, DETECTIVE, HACKER, CIVILIAN, assigned privately on the server.
- Six uppercase alphanumeric room codes; generation excludes I/O/0/1.
- Names: trimmed, 1–40 Unicode characters, no control/format characters; duplicates allowed.
- Independent 256-bit bearer tokens, SHA-256 digests stored with global uniqueness.
- This tab's sessionStorage retains its seat on refresh. Up to four recent seats are also
  kept in localStorage so a closed tab can explicitly "Rejoin as …"; nothing rejoins automatically.
- Registration is not idempotent and is never automatically retried by the UI.
- No automatic room/token expiry, seat transfer, token rotation or real leave API.
- Poll the lobby every two seconds and the game every second; never publish private roles or keys.

## Gameplay policy (implemented candidate)

- Five rounds maximum. Each follows SABOTAGE → CHALLENGE → DISCUSSION → VOTING →
  ROUND_RESULTS. A nonterminal resolution advances to SABOTAGE of the next round.
  NEXT_ROUND is a transition, never a stored phase. GAME_OVER is terminal.
- Server windows: sabotage 15s, challenge **120s** (changed from the 180s proposal to
  match the challenge engine), discussion 60s, voting 30s, round results 10s;
  configurable via `CODEMAFIA_PHASE_SECONDS` for demos/tests. Deadlines are persisted.
  Instead of a timer worker or host "advance" request, every authenticated game read/
  action applies due transitions from stored deadlines (catch-up). Nobody can skip a deadline.
- The server locks the session, verifies phase/deadline and accepts an action only before
  that deadline. Accepted operations resolve atomically. Clients cannot set phases, round
  numbers or deadlines; they send the round they are acting in only as a precondition
  (mismatch → 409 STALE_STATE). Server clock: the application host's UTC clock (single
  server MVP).
- Use challenge pair CM01/02 in round 1 through CM09/10 in round 5. Both are
  available simultaneously. A unique challenge can increase team progress once.
- Active players, including Mafia, may answer. Answers are 1–2000 characters;
  compare with a server-only key after normalizing both sides (capitals and extra
  spaces ignored, numbers by value, comma lists item by item; AGREED Dec 1, Week 14,
  backend/app/challenges/matching.py; earlier candidate was case-sensitive).
  At most three attempts per player/challenge/round. A wrong accepted answer
  subtracts 15s from the shared challenge deadline, floored at database time.
  Solving both challenges closes CHALLENGE early; otherwise wait for its deadline.
- Active Mafia may choose REDUCE_TIME or HIDE_CLUE during SABOTAGE, at most one
  action per round and three per match. REDUCE_TIME subtracts 30s from the next
  challenge window, minimum 15s; HIDE_CLUE hides the marked clue for its first
  30s. No action means pass. Effects expire in that round and never stack across rounds.
- Discussion uses an external conversation channel; built-in chat is out of scope.
- One immutable vote per active player/round; candidate must be another active
  member. Self-votes/replacements are rejected. Missing votes abstain at deadline.
  Close voting early if every active player voted, otherwise at its deadline.
- Rounds 1–2 never eliminate. Rounds 3–5 eliminate only with a strict majority of
  all active players: floor(active/2)+1. Ties or insufficient votes eliminate nobody.
  Apply elimination atomically at ROUND_RESULTS; eliminated players cannot act.
- NON_MAFIA wins immediately at eight unique solves or Mafia elimination. MAFIA
  wins when only one non-Mafia player remains, or round 5 resolves without a
  non-Mafia win. If conditions coincide, evaluate NON_MAFIA before MAFIA.
- Disconnection does not pause timers or remove identities. Missing actions
  timeout/abstain; no replacement seat. Private roles remain private until GAME_OVER.
- Completed results persist winner, reason, progress, round, time and scores.
  The release candidate awards 100 points to each winning-side player and 10 to
  the first correct solver of each unique challenge. Scores do not affect wins.
- Saved-seat history lists finished rooms for which the browser retains credentials.
  Administrators can remove completed matches older than an explicit threshold.

Open questions for the team (current implemented behaviour in brackets):
1. Escape and Mafia elimination in the same resolution — report ESCAPED or
   MAFIA_ELIMINATED? [ESCAPED]
2. Should SABOTAGE close early once the Mafia acts? [No: closing early would reveal it.]
3. Reveal an eliminated player's role immediately? [No, only at GAME_OVER.]

Public deployment still requires a reviewed expiry/rate-limit/retention policy.

## Required agreement record

| Member | Rulebook agreement | Evidence |
|---|---|---|
| Jiya Gorasiya | Pending explicit rule approval | Implementation request is not rule sign-off |
| Priyanshi Sitlani | Pending | No recorded approval |
| Gabriella Luciani | Pending | No recorded approval |
| Michael Garcia | Pending | No recorded approval |

**How to approve.** Each member reads SPECIFICATION.md and this file, then comments
on the integration pull request: "I approve SPECIFICATION.md as the final MVP rules"
(or lists requested changes and answers to the three open questions). Jiya then
replaces that member's row with the date and the comment link. Never edit someone
else's row without their own comment as evidence. If the team changes a rule, update
SPECIFICATION.md, API.md and the code/tests together.
