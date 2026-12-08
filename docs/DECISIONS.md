# Game decisions and team sign-off

The [specification](../SPECIFICATION.md) records the rules implemented on `main`. This document records the reasons for selected decisions and the separate coursework sign-off.

## Decisions and open questions

| Decision | Current behavior and reason |
|---|---|
| Challenge window | 120 seconds, replacing the original 180-second proposal to match Gabriella’s challenge engine. |
| Phase advancement | The server applies elapsed transitions from persisted deadlines. This replaces the proposed host-only advance action and keeps staggered clients on one timeline. |
| Answer matching | The December 1 Week 14 decision replaced exact spelling with normalization of case, spacing, numeric values and comma-separated lists. |
| Simultaneous win reasons | The current evaluation prefers escape over Mafia elimination. Confirm this precedence if both conditions are ever resolved together. |
| Early sabotage close | The full window remains available so players cannot infer an action from an early transition. |
| Eliminated roles | Held private until the match ends. |
| Retention and hosting | The [deployment guide](DEPLOYMENT.md) records the outstanding review of public exposure, rate limits, token expiry, backups and retention. |

## Required agreement record

The team's project tracker asked that the voting, winning and round rules be "agreed by
all four" (CM-11-JI-1). It did not define a written sign-off procedure. The course
syllabus does not require one. [CONTRIBUTING.md](../CONTRIBUTING.md) suggests a GitHub
comment approving the [specification](../SPECIFICATION.md) or requesting changes.

| Member | Explicit written sign-off | Evidence of working to the shared rules |
|---|---|---|
| Jiya Gorasiya | Not recorded | Wrote the specification and API contract (CM-11-JI-1) |
| Priyanshi Sitlani | Not recorded | Rules tests for majority, ties, rounds 1–2 and early wins against the kept engine (#24, #26). In #24 she states that the team kept Jiya's rules unchanged. |
| Gabriella Luciani | Not recorded | Challenge engine to the shared 8-of-10 and penalty rules (#19, #20). Her commit 931bc03 records the December 1 answer-rule decision as agreed by the team. |
| Michael Garcia | Not recorded | Winner evaluation and sabotage limits implemented to the shared rules (#18) |

**Status checked December 8, 2026:** no member has posted a GitHub comment, review or issue
comment that explicitly approves the specification or requests changes to it. The
evidence column shows collaborative implementation of the shared rules. It is not
treated as a signature. Any member who later records explicit agreement can add their
comment link and date here. See the [contribution record](CONTRIBUTIONS_AND_AI_USE.md) for individual attribution and AI-use confirmation.
