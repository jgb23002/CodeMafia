# CodeMafia: Escape the System — Game Specification

**University of Connecticut — CSE 4095: Agentic Programming**

**Team 10:** Jiya Gorasiya, Priyanshi Sitlani, Gabriella Luciani, and Michael Garcia.

## 1. Project Overview

CodeMafia is a four-player multiplayer game combining social deduction, programming challenges, and escape-room puzzles.

Three players collaborate to escape while a hidden Mafia player attempts to prevent their success through sabotage and strategic gameplay.

The application uses React, TypeScript, FastAPI, and PostgreSQL. The backend controls gameplay rules, player identities, secret roles, timers, challenge validation, voting, scoring, and winning conditions.

The final application includes the original MVP, public matchmaking, automated bots, role abilities, communication features, multiple challenge decks, and improvements based on peer feedback.

## 2. Player Identity and Room Management

- Each match supports exactly four player seats.
- Players select a display name and avatar.
- Display names contain 1–40 characters and are not authentication credentials.
- Private rooms use six-character room codes.
- Generated room codes exclude `I`, `O`, `0`, and `1`.
- Each player receives a unique identity and private authentication token.
- Authentication tokens are stored as SHA-256 digests in PostgreSQL.
- Room codes alone do not grant access to private player information.
- Full or already-started rooms reject new registrations.
- Authenticated duplicate registration requests are rejected.
- Reconnecting players reuse their existing credentials.

## 3. Multiplayer Modes

### Private Rooms

- The room creator becomes the host.
- Three additional human players join using the room code.
- Only the host can start the match.
- Exactly four active players are required.
- Hosts can select an available challenge deck.
- Guests can leave waiting rooms and release their seats.
- If the host leaves a waiting private room, the room closes.

### Public Matchmaking

- Players join the oldest eligible public waiting room.
- Public matches always use the Classic challenge deck.
- Automated bots fill empty seats when bot filling is enabled.
- Bots arrive after configured delays and are automatically ready.
- Eligible human players can replace bots before the countdown expires.
- Replacing a bot resets human readiness.
- All human players must confirm readiness before the five-second countdown begins.
- Player departures or missed heartbeats cancel the countdown.
- Waiting players are considered disconnected after eight seconds without a heartbeat.
- Waiting seats expire after 35 seconds without a heartbeat.

Bots follow the same server-side gameplay, challenge, voting, sabotage, ability, and scoring rules as human players.

New players cannot replace existing players after a match begins.

## 4. Secret Roles and Abilities

The server randomly assigns exactly one of each role when a match starts.

| Role | Objective | Ability | Usage |
|---|---|---|---|
| Mafia | Prevent the team from escaping. | Remove up to 30 seconds from the upcoming challenge or hide its escape clue for 30 seconds. | Sabotage phase; once per round, three times per match. |
| Detective | Identify the Mafia. | Privately investigate whether another active player is the Mafia. | Discussion from round three; once per match. |
| Hacker | Recover from Mafia sabotage. | Restore removed time or recover a hidden clue. | Active Challenge phase; one use per match shared between both options. |
| Civilian | Help the team complete challenges. | Add 15 seconds to the shared challenge timer. | Active Challenge phase; once per match. |

Role assignments are private until the final results screen.

The Detective's investigation reveals whether the selected player is the Mafia without revealing an innocent player's specific role.

Abilities are validated by the backend. Invalid requests do not consume usage, and duplicate requests cannot apply the same effect twice.

Support abilities cannot reopen completed or expired challenges. Hacker recovery does not restore the Mafia's sabotage allowance.

Abilities do not award points.

See the [Role Abilities Guide](docs/ROLE_ABILITIES.md).

## 5. Gameplay Structure

Each match contains a maximum of five rounds.

Every round follows the following gameplay phases:

| Phase | Default Duration | Purpose |
|---|---:|---|
| Sabotage | 15 seconds | The Mafia may interfere with the upcoming challenges. |
| Challenge | 120 seconds | Players solve coding and escape-room challenges. |
| Discussion | 60 seconds | Players communicate and discuss suspicions. |
| Voting | 30 seconds | Players vote or abstain. |
| Round Results | 10 seconds | Players review the round outcome. |

```text
WAITING
   ↓
SABOTAGE
   ↓
CHALLENGE
   ↓
DISCUSSION
   ↓
VOTING
   ↓
ROUND_RESULTS
   ↓
NEXT ROUND or GAME_OVER
```

The server controls every phase transition using persisted deadlines and validated gameplay actions.

`NEXT ROUND` represents progression to the next round, not a separate stored gameplay phase.

The server can process elapsed phase transitions when clients retrieve game state or perform gameplay actions.

There is no background gameplay worker or client-controlled phase advancement.

Phase durations can be configured for local demonstrations and testing through `CODEMAFIA_PHASE_SECONDS`.

## 6. Challenges and Answer Validation

Each challenge deck contains ten challenges, with one coding challenge and one escape puzzle per round.

| Deck | Challenge IDs | Availability |
|---|---|---|
| Classic | CM01–CM10 | Public and private rooms |
| Data Lab | DL01–DL10 | Private rooms only |

The Data Lab challenge content was authored by Gabriella Luciani and includes numerical and multiple-choice questions.

The selected challenge deck remains fixed throughout the match.

### Challenge Rules

- Each active player receives three attempts per challenge under the default rule.
- Incorrect answers remove 15 seconds from the shared challenge deadline.
- Supported differences in capitalization, spacing, numerical values, and comma-separated lists are normalized.
- Invalid numerical or multiple-choice answer formats do not consume an attempt or apply a penalty.
- Challenge submissions are validated by the server without executing submitted code.
- Each challenge can be completed only once.
- Solving both challenges advances the game before the challenge timer expires.
- Completing eight unique challenges immediately ends the game with an Escape Team victory.
- Successful first solves generate shared notifications and award 10 points to the solver.

Open challenge solutions remain protected. Eligible resolved challenges may display correct answers and explanations during the active challenge window.

Private Classic production challenge definitions remain outside the public repository. Data Lab answers are publicly available, which is why the deck is restricted to private rooms.

An optional shared-tries rule is implemented for local testing but remains disabled by default.

See the [API Documentation](API.md) for supported answer formats and attempt configurations.

## 7. Mafia Sabotage

Only the active Mafia can perform sabotage during the Sabotage phase.

| Action | Effect |
|---|---|
| `REDUCE_TIME` | Removes up to 30 seconds from the upcoming challenge duration. |
| `HIDE_CLUE` | Conceals the escape clue for the first 30 seconds of the Challenge phase. |

Time sabotage cannot reduce a configured challenge window below 15 seconds. If the configured duration is already 15 seconds or less, no time is removed.

The Mafia can sabotage once per round and three times per match.

Passing does not consume sabotage usage. Sabotage effects do not carry over to later rounds.

Other players cannot determine whether the Mafia has acted while the Sabotage phase remains open.

## 8. Discussion and Voting

### Discussion

Players can communicate through text chat and available voice communication.

Each active human can select or withdraw **Skip Discussion**.

The Discussion phase ends when all eligible active human players confirm readiness or the timer expires. Bots do not prevent an early transition.

### Voting

- Each active player can submit one final ballot per round.
- Players cannot vote for themselves or eliminated players.
- Skip Vote records an abstention.
- Missing votes are treated as abstentions.
- Abstentions do not reduce the required majority.
- Rounds one and two record suspicion without eliminating players.
- Rounds three through five require a strict majority for elimination.
- Ties and insufficient votes result in no elimination.
- Other players' individual ballots remain private.

| Active Players | Votes Required for Elimination |
|---|---:|
| 4 | 3 |
| 3 | 2 |
| 2 | 2 |

The Voting phase ends early when all active players have completed their ballots.

Eliminated players remain spectators and cannot submit answers, vote, sabotage, or activate role abilities.

## 9. Winning Conditions and Scoring

| Winning Side | Reason | Condition |
|---|---|---|
| Escape Team | `ESCAPED` | Eight unique challenges are completed. |
| Escape Team | `MAFIA_ELIMINATED` | The Mafia is eliminated through majority voting. |
| Mafia | `MAFIA_PARITY` | At most one non-Mafia player remains active. |
| Mafia | `ROUND_LIMIT` | Round five ends without an Escape Team victory. |

The Escape Team's winning conditions are evaluated first.

Final results, winning reason, completed challenge count, final round, completion time, and player scores are stored atomically in PostgreSQL.

### Scoring

| Achievement | Points |
|---|---:|
| Winning-side player | 100 |
| First successful solve of a unique challenge | 10 |
| Role ability usage | 0 |

Scores do not determine the winning side.

Final results reveal all player roles and individual scores.

## 10. Communication

### Text Chat

- Available in public and private rooms from the lobby through final results.
- Only authenticated room members can access messages.
- Active players can send messages containing 1–300 characters.
- Each player can send up to five messages per ten seconds.
- Eliminated players can read messages but cannot post.
- Players can block or report inappropriate communication.
- System messages announce challenge solves and neutral gameplay events.

### Voice Chat

- Uses WebRTC audio and WebSocket signaling.
- Requires at least two eligible active human players.
- Microphone access requires browser permission.
- Microphones initially remain muted.
- Supports mute, individual mute, deafen, blocking, reporting, and reconnection.
- Automated bots do not participate in voice communication.
- Public voice is disabled by default and requires TURN relay infrastructure when enabled in production.
- Leaving voice or the room releases microphone capture in the application.
- Elimination revokes signaling eligibility and closes audio in the application.

Direct WebRTC connections may expose network addresses to peers. Strict server-enforced media revocation would require a dedicated media server.

CodeMafia does not record voice audio.

See the [Deployment Guide](docs/DEPLOYMENT.md) for voice configuration and hosting requirements.

## 11. Reconnection and Match History

The frontend retains player credentials to support reconnection and saved match results.

- Refreshing preserves the current player seat and role.
- The browser remembers up to four recent seats.
- Disconnected players can reconnect using their original credentials.
- Disconnecting does not pause gameplay timers.
- Outdated gameplay actions are rejected when their round or phase no longer matches the server state.
- Clients discard older shared-state versions.
- Leave Game requires confirmation before returning to the home screen.
- Active match credentials remain available for reconnection.
- Completed results can be reopened through Match History.
- Forget removes the saved browser access to a match.

The application does not provide global user accounts, cross-device credential recovery, or seat transfers.

Match history remains accessible while the required credentials are retained and the corresponding records remain available on the server.

## 12. Server Authority and Security

The backend is responsible for all authoritative gameplay decisions.

| Security Area | Implementation |
|---|---|
| Authentication | Room-specific bearer credentials |
| Authorization | Server-controlled membership, host permissions, roles, and eligibility |
| Role Privacy | Caller-specific role information |
| Challenge Privacy | Protected private production answers |
| Synchronization | Shared state versions and persisted server deadlines |
| Concurrency | Room-level database locking and transactions |
| Input Validation | Validated request fields and gameplay actions |
| Database Security | Parameterized SQL queries |
| Error Handling | Safe and consistent API error responses |
| Communication | Room-isolated chat and authenticated voice signaling |
| Transport Security | HTTPS and secure WebSockets in production |

The frontend renders authorized server state. Browser mock mode is intended for offline demonstrations and does not provide a security boundary.

## 13. Verification

The final application was verified through automated tests, real PostgreSQL integration tests, browser scenarios, and hosted multiplayer testing.

| Verification Area | Result |
|---|---:|
| Backend Tests | 515 passed |
| Frontend Tests | 265 passed |
| Playwright Browser Tests | 17 passed |
| **Total Automated Tests** | **797 passed** |
| **Hosted Production Checks** | **122/122 passed** |

Backend, Frontend, and Integration CI checks also passed.

Physical microphone testing across separate networks, production TURN relay verification, physical mobile-device testing, and production API restart testing remain outstanding.

## 14. Related Documentation

- [Main README](README.md)
- [API Documentation](API.md)
- [Database Documentation](DATABASE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Game and Technical Decisions](docs/DECISIONS.md)
- [Role Abilities](docs/ROLE_ABILITIES.md)
- [MVP Verification](docs/MVP_VERIFICATION.md)
- [Quality Assurance](docs/QA_CHECKLIST.md)
- [Deployment Guide](docs/DEPLOYMENT.md)

The specification, API contract, application implementation, and verification tests should remain consistent whenever gameplay rules change.