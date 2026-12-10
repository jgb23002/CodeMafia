# Role abilities

Open **Private role abilities** during a match to see your objective, remaining
uses and available actions. Abilities award no points.

| Role | Ability | When and how often |
| --- | --- | --- |
| Mafia | Remove up to 30 seconds from the coming challenge, or hide its escape clue for the first 30 seconds. The time cut stops at 15 seconds and has no effect on a shorter configured window. | Sabotage phase, at most once per round and three times per match. Passing uses nothing. |
| Detective | Privately learn whether another active player in the room is the Mafia. | Discussion from Round 3, once per match. The result never casts a vote or reveals an innocent role. |
| Hacker | Recover a still-hidden clue or restore the seconds actually removed by sabotage. | During an active Challenge phase. Both choices share one use per match. |
| Civilian | Add exactly 15 seconds to the shared challenge timer, including in rounds without sabotage. | During an active Challenge phase, once per match. |

The server authorizes the seat, active status, role, round, target, phase and
clock. It stores the action and its effects under the room lock. A rejected
request uses no allowance. An active Detective, Hacker or Civilian in an
unfinished match can retry an identical action with the same request ID and
receive its original receipt. A Hacker recovery leaves the Mafia’s sabotage usage in place.

Time changes apply to the persisted challenge deadline. For example, a
40-second round shortened to 15 seconds has 25 seconds available for recovery.
Elapsed time and wrong-answer penalties still count. Neither support ability
reopens a solved round or expired clock. The Detective can reopen the private
result after refresh while active, and investigation does not move the shared
state version. Recovery and time changes appear as neutral room notices without
identifying the actor. The frontend announces new ability events once. Full
roles are revealed on the final results screen.

Bot Mafia favours clues early, favours time cuts in elimination rounds, and avoids
time cuts that would remove no seconds. The Hacker bot tries an
early recovery when needed, the Civilian bot waits until the timer is low, and
the Detective bot can favour a confirmed suspect only after investigating.
Bots and people use the same server ability rules. Automated full-match runs
exercise varying human and bot counts. Use four-human playtests to evaluate strategy and balance.

## Try the role abilities

Use the [main local setup](../README.md#run-locally). **How to Play** includes
offline practice for all four roles. For a live private room, join from four
separate browser profiles and use each seat after the private reveal. Use
separate matches for both Hacker options. Enable bots in a local public room
to practise with fewer than four people.

The browser mock runs the classic simulation. Use tutorial practice for offline
ability drills or the real API to test them in a match.

## Checks and deployment

The [Playwright scenarios](../frontend/e2e/role-abilities.spec.ts) exercise
offline practice, synchronized timers, mobile controls, private investigation
after refresh and clue recovery. The [backend cases](../backend/tests/test_role_abilities.py)
cover authorization, exact timer arithmetic, concurrent use and bots. See
[QA instructions](QA_CHECKLIST.md#role-abilities-and-room-communication) and
[verification evidence](MVP_VERIFICATION.md#requirements-and-verification).

Migration 010 added the role-ability ledger and the time-sabotage amount.
[Hosted database upgrades](DEPLOYMENT.md#upgrade-the-existing-render-services)
