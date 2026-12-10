# Role Abilities

Each role in CodeMafia has a unique ability that introduces strategy and encourages teamwork. Players can access their abilities through the **Private Role Abilities** panel during gameplay.

## Character Abilities

| Role | Ability | Usage |
|---|---|---|
| **Mafia** | Remove up to 30 seconds from the challenge timer or hide an escape clue for 30 seconds. The time reduction cannot lower the timer below 15 seconds. | Sabotage phase; once per round, up to three times per match. |
| **Detective** | Privately determine whether another active player is the Mafia. | Discussion phase from round three; once per match. |
| **Hacker** | Recover a hidden clue or restore time removed by Mafia sabotage. | Challenge phase; one use per match shared between both options. |
| **Civilian** | Add 15 seconds to the shared challenge timer. | Challenge phase; once per match. |

## Ability Rules

- All abilities are validated and processed by the backend.
- Abilities can only be used during their permitted gameplay phases.
- Invalid actions do not consume ability usage.
- Duplicate requests cannot apply an ability twice.
- Abilities do not award additional points.
- Timer changes are synchronized across all players.
- Support abilities cannot reopen completed or expired challenges.
- Detective investigation results remain private.
- Hacker recovery does not restore the Mafia's sabotage allowance.
- All player roles are revealed when the match ends.

## Bot Behavior

Automated bots follow the same server-side ability rules as human players. Their decisions depend on gameplay conditions, remaining time, sabotage effects, and available information.

## Testing and Verification

Role abilities can be explored through the interactive tutorial, offline practice mode, or live multiplayer matches.

Automated testing covers authorization, usage restrictions, timer calculations, private investigations, clue recovery, concurrent actions, bot behavior, and responsive ability controls.

Supporting tests:

- `backend/tests/test_role_abilities.py`
- `frontend/e2e/role-abilities.spec.ts`

Additional results are available in [MVP Verification](MVP_VERIFICATION.md).