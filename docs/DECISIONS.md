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

Coursework sign-off requires an individual record from each teammate. Each member can link a GitHub comment approving the [specification](../SPECIFICATION.md) or stating their requested changes.

| Member | Rulebook agreement | Evidence |
|---|---|---|
| Jiya Gorasiya | Pending recorded rulebook sign-off | — |
| Priyanshi Sitlani | Pending recorded rulebook sign-off | — |
| Gabriella Luciani | Pending recorded rulebook sign-off | — |
| Michael Garcia | Pending recorded rulebook sign-off | — |

Record each person's own comment and date here. See the [contribution record](CONTRIBUTIONS_AND_AI_USE.md) for individual attribution and AI-use confirmation.
