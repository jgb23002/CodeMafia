# Game decisions and team sign-off

The [specification](../SPECIFICATION.md) defines the game rules. This record explains selected decisions and the evidence of team agreement.

## Gameplay and technical decisions

| Decision | Current behavior and reason |
|---|---|
| Challenge window | 120 seconds, replacing the original 180-second proposal to match Gabriella’s challenge engine. |
| Phase advancement | The server applies elapsed transitions from persisted deadlines. This replaces the proposed host-only advance action and keeps staggered clients on one timeline. |
| Answer matching | The December 1 Week 14 decision replaced exact spelling with normalization of case, spacing, numeric values and comma-separated lists. |
| Simultaneous win reasons | If the winner evaluator receives both eight or more unique solves and an eliminated Mafia, it returns `NON_MAFIA / ESCAPED` because it checks the solve threshold first. Normal play evaluates escape during Challenge and elimination during Voting. [Evaluator](../backend/app/matches.py) · [Precedence tests](../backend/tests/test_matches.py) |
| Early sabotage close | The full window remains available so players cannot infer an action from an early transition. |
| Eliminated roles | Held private until the match ends. |
| Challenge attempts | The default remains three attempts per player per challenge. Gabriella’s optional shared-tries proposal limits each player to one try to discourage guessing every choice and reduce the time one player can cost the team. It is off by default pending team agreement. [Challenge API](../API.md#challenge-formats-and-the-proposed-shared-tries-rule-gabriella-dec-2026) |
| Retention and hosting | The [deployment guide](DEPLOYMENT.md) records the outstanding review of public exposure, rate limits, token expiry, backups and retention. |

## Required agreement record

The project tracker asked all four members to agree to the voting, winning and
round rules (CM-11-JI-1). The tracker and syllabus left the format of that agreement
open. The December 8, 2026 check found no explicit written approval of the
specification from any member. The table records evidence of collaborative implementation.
[Contributions and review history](CONTRIBUTIONS_AND_AI_USE.md)

| Member | Evidence of working to the shared rules |
|---|---|
| Jiya Gorasiya | Wrote the specification and API contract (CM-11-JI-1). |
| Priyanshi Sitlani | Tested majorities, ties, suspicion-only rounds and early wins in #24 and #26. In #24 she says the team kept Jiya’s rules. |
| Gabriella Luciani | Implemented the shared 8-of-10 and penalty rules in #19 and #20. Commit `931bc03` records the team’s December 1 answer-rule decision. |
| Michael Garcia | Implemented winner evaluation and sabotage limits in #18. |
