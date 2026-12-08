# Role abilities

CodeMafia keeps four players, five rounds, the existing win conditions and the
original scoring. Every player opens **Private role abilities** during play
to see their own objective, remaining uses and available actions.

| Role | Ability | When and how often |
| --- | --- | --- |
| Mafia | Remove up to 30 seconds from the coming challenge, or hide its escape clue for 30 seconds. | Sabotage phase, at most once per round and three times per match. |
| Detective | Privately learn whether another active player in the room is the Mafia. | Discussion from Round 3, once per match. The result never casts a vote or reveals an innocent role. |
| Hacker | Recover a still-hidden clue or restore the seconds actually removed by sabotage. | During an active Challenge phase. Both choices share one use per match. |
| Civilian | Add exactly 15 seconds to the shared challenge timer, including in rounds without sabotage. | During an active Challenge phase, once per match. |

The server checks the authenticated seat, current role, target, phase and clock.
It locks the room while storing an ability and its effects. A rejected request
uses none of the allowance. Repeating the same request ID in the same seat
returns its existing receipt and applies no second effect. Mafia sabotage
retains the existing unique per-round record and per-match cap. The Hacker
does not refund that record.

Time changes apply to the persisted challenge deadline. For example, a
40-second round shortened to 15 seconds has 25 seconds available for recovery.
Elapsed time and wrong-answer penalties still count. Neither support ability
reopens a solved round or expired clock. The Detective can reopen the private
result after refresh while active, and investigation does not move the shared
state version. The other abilities publish only neutral event types and rounds.
The frontend announces each new public event once and skips prior events on reload.
Full roles remain available on the final results screen.

Bot Mafia favours clues early, favours time cuts in elimination rounds, and avoids
time cuts that would remove no seconds. The Hacker bot tries an
early recovery when needed, the Civilian bot waits until the timer is low, and
the Detective bot can favour a confirmed suspect only after investigating.
Bots and people use the same server validation. The new abilities award no
points. Automated full-match runs exercise varying human and bot counts. Use
four-human playtests to judge strategy and balance.

## Try the role abilities

Use the [main local setup](../README.md#run-locally). **How to Play** includes
offline practice for all four roles. For a live private room, join from four
separate browser profiles and use each seat after the private reveal. Use
separate matches for both Hacker options. Enable bots in a local public room
to practise with fewer than four people.

The browser mock runs the classic simulation. Use tutorial practice for offline
ability drills or the real API to test them in a match.

## Checks and deployment

Use the [QA guide](QA_CHECKLIST.md#public-matchmaking-and-voice) to run the
`PW_ROLE_ABILITIES` browser scenarios. They exercise synchronized timers,
mobile controls, private investigation after refresh, and clue recovery. The
backend cases cover authorization, exact timer arithmetic, concurrent use,
bot actions, and schema upgrades.

The feature’s recorded local results were 473 backend and 249 frontend tests,
compared with 450 backend and 245 frontend tests and nine Chromium scenarios
at its baseline. These counts describe that development stage. See
[MVP verification](MVP_VERIFICATION.md) for release evidence.

Migration 010 added the role-ability ledger and the time-sabotage amount.
The [deployment guide](DEPLOYMENT.md#upgrade-the-existing-render-services)
is authoritative for upgrading a hosted database and checking schema 11.
Use four-human playtests for strategy and balance and the
[hosted voice checks](QA_CHECKLIST.md#public-matchmaking-and-voice) for physical
microphones and separate networks.
