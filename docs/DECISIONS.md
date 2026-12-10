# Game and technical decisions

The [specification](../SPECIFICATION.md) defines the game rules. This record explains
decisions that changed or refined the original proposal.

| Decision | Current behavior and reason |
|---|---|
| Server authority | The server assigns roles, checks answers, counts votes and declares winners. Clients poll one `/game` snapshot, so every browser follows the same timeline and stale clients cannot override it. |
| Challenge window | 120 seconds, replacing the original 180-second proposal to match Gabriella's challenge engine. |
| Phase advancement | The server applies elapsed transitions from persisted deadlines. This replaces the proposed host-only advance action and keeps staggered clients on one timeline. |
| Answer matching | The December 1 Week 14 decision replaced exact spelling with normalization of case, spacing, numeric values and comma-separated lists. |
| Simultaneous win reasons | If the winner evaluator receives both eight or more unique solves and an eliminated Mafia, it returns `NON_MAFIA / ESCAPED` because it checks the solve threshold first. Normal play evaluates escape during Challenge and elimination during Voting. [Evaluator](../backend/app/matches.py) · [Precedence tests](../backend/tests/test_matches.py) |
| Early sabotage close | The full window remains available so players cannot infer an action from an early transition. |
| Eliminated roles | Held private until the match ends. |
| Challenge attempts | The default remains three attempts per player per challenge. Gabriella's optional shared-tries proposal limits each player to one try to discourage guessing every choice and reduce the time one player can cost the team. It is off by default until the team decides. [Challenge API](../API.md#challenge-formats-and-the-proposed-shared-tries-rule-gabriella-dec-2026) |
| Challenge decks | Production puzzles stay in a private file outside Git. Gabriella's Data Lab challenges have public answers in this repository, so they form a separate deck that hosts can choose only for private rooms. Public matchmaking always uses the Classic deck. [Challenge decks](../DATABASE.md#challenge-decks) |
| Optional features | Role abilities, room chat and voice were optional in the proposal and were added after the MVP, behind the same server checks as the core game. |
| Retention and hosting | Ingress rate limits, token expiry and a retention schedule remain operator decisions. See the [public release checklist](DEPLOYMENT.md#public-release-checklist). |

**Team agreement.** The tracker asked all four members to agree to the voting, winning and
round rules (CM-11-JI-1) but did not set a format. No written sign-off of the
specification is recorded. Each member implemented or tested against the shared rules:
Jiya wrote the specification and API contract; Michael implemented winner evaluation and
sabotage limits (#18); Gabriella implemented the 8-of-10 and penalty rules (#19, #20) and
recorded the December 1 answer-rule decision in `931bc03`; Priyanshi tested majorities,
ties, suspicion-only rounds and early wins (#24, #26) and noted in #24 that the team kept
Jiya's rules.
