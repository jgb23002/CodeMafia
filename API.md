# CodeMafia - API and Signaling Contract

## Overview

The CodeMafia backend is implemented using FastAPI and PostgreSQL. The API supports room management, player authentication, private roles, synchronized gameplay, challenges, voting, sabotage, role abilities, scoring, saved match results, public matchmaking, text communication, voice signaling, and challenge deck selection.

The application entry point is `backend.app.main:create_app`.

The production readiness endpoint is:

`GET /health`

Successful response:

```json
{
  "status": "ok",
  "database": "ok",
  "schema_version": 12
}
```

The readiness endpoint performs a database query and returns HTTP 503 when the required database or schema is unavailable.

See the [Game Specification](SPECIFICATION.md) and [Game and Technical Decisions](docs/DECISIONS.md) for additional information.

## API Conventions and Types

- Base path: `/api`
- Request and response format: JSON
- Identifiers: UUID strings unless otherwise specified
- Timestamps: UTC ISO 8601
- Authentication: Room-specific bearer tokens
- Production communication: HTTPS and secure WebSockets

Protected HTTP endpoints require:

```http
Authorization: Bearer <player_token>
```

Voice signaling receives authentication through the first WebSocket message.

Room codes identify rooms but do not authenticate players. Player identity, host permissions, and role privileges are determined by the server.

Authentication tokens must not be included in URLs.

| Type | Representation |
|---|---|
| Session ID | UUID string |
| Player ID | UUID string |
| Challenge ID | CM01–CM10 for Classic; DL01–DL10 for Data Lab |
| Room Code | Six uppercase ASCII letters or digits. Generated codes exclude I, O, 0, and 1. |
| Player Token | 43 URL-safe characters encoding 32 random bytes |
| Display Name | Trimmed Unicode text containing 1–40 characters without control or format characters |
| Avatar ID | `orbit`, `circuit`, `pulse`, `signal`, `beacon`, or `wave`; defaults to `orbit` |
| Challenge Deck | `STANDARD` or `DATA_LAB` |
| Phase | `WAITING`, `SABOTAGE`, `CHALLENGE`, `DISCUSSION`, `VOTING`, `ROUND_RESULTS`, `GAME_OVER` |
| Role | `MAFIA`, `DETECTIVE`, `HACKER`, `CIVILIAN` |
| Round | 0 while waiting; 1–5 during gameplay |
| Winner | `NON_MAFIA`, `MAFIA`, or `null` before completion |

Display names are non-unique labels. Player identities are established through unique UUID and token pairs.

Room creation, private-room joining, and public matchmaking accept an optional `avatar_id`. Avatars are display preferences and do not affect player permissions or identity.

Private registration requests can create new player identities. Public matchmaking retries reuse the same waiting seat through a client-generated search credential.

The frontend stores the current tab's seat in `sessionStorage` and up to four recent seats in `localStorage` for reconnection and match history.

Session requests reject unknown fields, incorrect types, missing required fields, and invalid names. Room codes are case-sensitive.

Session responses use `Cache-Control: no-store`.

JSON examples throughout this document use illustrative identifiers and credentials. Examples marked as abbreviated omit additional response fields for readability.

## Error Handling

API errors use a consistent response envelope.

```json
{
  "error": {
    "code": "ROOM_FULL",
    "message": "The room already has four players.",
    "details": {}
  }
}
```

The error response contains:

- `code`: Stable application error identifier.
- `message`: Safe, human-readable explanation.
- `details`: Additional validation information when applicable.

Validation details do not include sensitive submitted values. Unauthorized responses include `WWW-Authenticate: Bearer`.

Internal exceptions, SQL statements, private credentials, secret roles, and private answer keys must not appear in error responses.

| HTTP Status | Error Codes | Meaning |
|---|---|---|
| 400 | `HTTP_ERROR` | Malformed HTTP or request encoding |
| 401 | `UNAUTHORIZED` | Missing, invalid, unknown, or tampered credentials |
| 403 | `NOT_ROOM_MEMBER`, `HOST_ONLY` | Insufficient permissions |
| 404 | `ROOM_NOT_FOUND` | Room does not exist |
| 409 | `ROOM_FULL`, `ALREADY_JOINED`, `GAME_ALREADY_STARTED`, `FOUR_PLAYERS_REQUIRED`, `INACTIVE_PLAYERS`, `ROLES_ALREADY_ASSIGNED`, `STATE_CONFLICT` | Room or gameplay conflict |
| 413 | `REQUEST_TOO_LARGE` | Request exceeds the configured size limit |
| 422 | `INVALID_REQUEST`, `INVALID_ROOM_CODE` | Invalid request fields or room code |
| 429 | Rate-limit errors | Request frequency exceeds the applicable limit |
| 500 | `ROOM_CREATION_FAILED`, `IDENTITY_CREATION_FAILED`, `PERSISTENCE_ERROR`, `ROLE_UNAVAILABLE`, `INTERNAL_ERROR` | Internal application or persistence failure |
| 503 | `SERVICE_UNAVAILABLE` | Required database or schema is unavailable |

Gameplay-specific errors include:

- `GAME_NOT_STARTED`
- `WRONG_PHASE`
- `STALE_STATE`
- `PLAYER_ELIMINATED`
- `CHALLENGE_NOT_FOUND`
- `CHALLENGE_RESOLVED`
- `TIME_EXPIRED`
- `ATTEMPT_LIMIT`
- `INVALID_ANSWER`
- `CANDIDATE_NOT_FOUND`
- `INELIGIBLE_CANDIDATE`
- `DUPLICATE_VOTE`
- `MAFIA_ONLY`
- `SABOTAGE_LIMIT`
- `INVALID_SABOTAGE`
- `GAME_NOT_OVER`
- `INVALID_MESSAGE`
- `CHAT_RATE_LIMITED`

A `STALE_STATE` response indicates that the client attempted an action for a round the server has already left. The client must retrieve the latest game state rather than automatically retrying the outdated action.

## 1. Create Room

`POST /api/sessions`

Authentication: Not required.

Request:

```json
{
  "display_name": "Jiya",
  "avatar_id": "pulse",
  "challenge_deck": "DATA_LAB"
}
```

The challenge deck is optional. Omitting it selects `STANDARD`, displayed as Classic.

The selected challenge deck remains fixed throughout the match. Public matchmaking always uses Classic.

Successful response — HTTP 201:

```json
{
  "session_id": "11111111-1111-4111-8111-111111111111",
  "room_code": "AB7K9Q",
  "player_id": "22222222-2222-4222-8222-222222222222",
  "player_token": "<private player token>",
  "is_host": true,
  "phase": "WAITING",
  "player_count": 1
}
```

The room and host identity are persisted within one database transaction. Unique room-code constraints prevent duplicate room creation.

Errors include invalid requests, unavailable challenge decks, room creation failures, and persistence failures.

An unknown challenge deck returns `422 INVALID_REQUEST`. A recognized deck that has not been seeded returns `409 DECK_UNAVAILABLE`.

### Challenge Decks

`GET /api/challenge-decks`

Authentication: Not required.

Returns the available challenge decks that hosts can select when creating private rooms.

```json
{
  "decks": [
    {
      "id": "STANDARD",
      "name": "Classic",
      "description": "The original CodeMafia challenges: short coding questions and escape clues."
    },
    {
      "id": "DATA_LAB",
      "name": "Data Lab",
      "description": "Multiple-choice and number puzzles about data science, code and logic, by Gabriella."
    }
  ]
}
```

A challenge deck appears only when its required challenge content is available in the database.

Classic uses challenge IDs `CM01`–`CM10`. Data Lab uses challenge IDs `DL01`–`DL10`.

Data Lab challenge content was authored by Gabriella Luciani.

## 2. Join Room

`POST /api/sessions/{code}/join`

Authentication: Not required for new registration.

Request:

```json
{
  "display_name": "Priyanshi"
}
```

Successful response — HTTP 201:

```json
{
  "session_id": "11111111-1111-4111-8111-111111111111",
  "room_code": "AB7K9Q",
  "player_id": "44444444-4444-4444-8444-444444444444",
  "player_token": "<private player token>",
  "is_host": false,
  "phase": "WAITING",
  "player_count": 2
}
```

Joining creates a new player identity and private token. The server validates room availability, capacity, and waiting status before registration.

Players cannot select their own identity, role, token, or permissions.

Duplicate display names are permitted. A full or already-started room does not create a partial player record.

Errors include `ROOM_NOT_FOUND`, `ROOM_FULL`, `GAME_ALREADY_STARTED`, `ALREADY_JOINED`, invalid requests, and persistence failures.

Reconnecting to an existing seat does not require a new registration.

## 3. Lobby

`GET /api/sessions/{code}`

Authentication: Valid room-member token.

Successful response — HTTP 200.

Abbreviated example:

```json
{
  "room_code": "AB7K9Q",
  "phase": "WAITING",
  "host_player_id": "22222222-2222-4222-8222-222222222222",
  "players": [
    {
      "player_id": "22222222-2222-4222-8222-222222222222",
      "display_name": "Jiya",
      "avatar_id": "pulse",
      "is_host": true,
      "is_active": true,
      "is_bot": false
    }
  ],
  "player_count": 1,
  "capacity": 4,
  "challenge_deck": "STANDARD",
  "challenge_deck_name": "Classic"
}
```

The lobby provides public player information, room capacity, host identity, current phase, and selected challenge deck.

Player roles and authentication credentials are not included in the public roster.

The lobby remains accessible to authenticated room members after the match begins.

Invalid credentials are rejected before room existence is checked.

## 4. Start Match

`POST /api/sessions/{code}/start`

Authentication: Private-room host.

Request:

```json
{}
```

Successful response — HTTP 200:

```json
{
  "room_code": "AB7K9Q",
  "phase": "SABOTAGE",
  "round": 1,
  "player_count": 4,
  "my_role": "DETECTIVE"
}
```

Starting a private match requires:

- Exactly four active players.
- A room in the `WAITING` phase.
- Valid host authentication.
- No existing role assignments.

The server securely assigns exactly one Mafia, Detective, Hacker, and Civilian.

Role assignments and the initial game-state update are committed together.

Repeated start requests are rejected and do not reassign roles.

Public matchmaking uses readiness-based automatic start rather than manual host start.

## 5. Caller-Private State

`GET /api/sessions/{code}/state`

Authentication: Valid room-member token.

Successful response — HTTP 200:

```json
{
  "room_code": "AB7K9Q",
  "phase": "SABOTAGE",
  "round": 1,
  "my_player_id": "22222222-2222-4222-8222-222222222222",
  "my_role": "DETECTIVE"
}
```

The response contains only the five fields shown above.

Before the match starts, the round is `0` and `my_role` is `null`.

After the match begins, the endpoint returns only the authenticated player's assigned role.

The server determines the caller's identity from the bearer token. Client-supplied identity information cannot override it.

Refreshing or reconnecting does not register another player, change room capacity, or reassign roles.

This endpoint remains caller-private even after the match ends.

If a required role assignment is unavailable, the server returns `ROLE_UNAVAILABLE` rather than revealing or substituting another player's role.

Responses use no-cache protections, including `Cache-Control: no-store` and `Vary: Authorization`.

### Reconnection and Duplicate Join Policy

Reconnection uses the original room-specific player token.

The frontend retains recent player seats and allows users to reconnect without registering again.

If a join request includes an existing valid same-room credential, the server returns `409 ALREADY_JOINED`.

An invalid provided credential returns HTTP 401. A credential belonging to another room returns HTTP 403.

A matching display name does not authenticate a returning player. Losing the original credential does not provide account recovery or access to another player's identity.

## 6. Challenges and Answers

### Retrieve Challenges

`GET /api/sessions/{code}/challenges`

Authentication: Valid member of a started room.

The endpoint returns the two challenges assigned to the current round: one coding challenge and one escape challenge.

Challenge responses do not expose raw answer-key objects or other players' submissions. Correct answers and explanations may be displayed for eligible resolved challenges during the active challenge window.

Open challenge answers remain protected.

Abbreviated response:

```json
{
  "room_code": "AB7K9Q",
  "phase": "CHALLENGE",
  "round": 1,
  "solved_count": 0,
  "escape_target": 8,
  "total_challenges": 10,
  "deadline": "2026-12-09T18:02:00+00:00",
  "seconds_remaining": 120,
  "challenges": [
    {
      "challenge_id": "CM01",
      "type": "CODING",
      "prompt": "What integer...",
      "status": "OPEN",
      "attempts_left": 3
    },
    {
      "challenge_id": "CM02",
      "type": "ESCAPE",
      "prompt": "Decode the displayed message...",
      "status": "OPEN",
      "attempts_left": 3
    }
  ],
  "winner": null
}
```

Challenge statuses:

| Status | Meaning |
|---|---|
| `OPEN` | Available for eligible answer submissions |
| `SOLVED` | Successfully completed by a player |
| `CLOSED` | No longer available for submissions |

Under the default attempt rule, `attempts_left` represents the authenticated player's remaining attempts.

Challenge prompts are redacted outside the applicable challenge window. Escape clues are also redacted during an active hide-clue sabotage.

### Submit Answer

`POST /api/sessions/{code}/answers`

Authentication: Active member during the `CHALLENGE` phase.

Request:

```json
{
  "challenge_id": "CM01",
  "answer": "12",
  "round": 1
}
```

The round field is optional. If provided, it must match the current server round.

An outdated round returns `409 STALE_STATE` without consuming an attempt.

Abbreviated successful response:

```json
{
  "challenge_id": "CM01",
  "correct": true,
  "solved_count": 1,
  "escape_target": 8,
  "attempts_left": 2,
  "penalty_seconds": 0,
  "deadline": "2026-12-09T18:02:00+00:00",
  "seconds_remaining": 87,
  "phase": "CHALLENGE",
  "winner": null
}
```

### Answer Validation Rules

- Answers must contain between 1 and 2000 characters.
- Supported differences in capitalization and spacing are normalized.
- Numerical answers are compared by value.
- Comma-separated lists are compared item by item.
- Each player receives three attempts per challenge under the default rule.
- A wrong answer removes 15 seconds from the shared challenge deadline.
- The shared deadline cannot be reduced to a time earlier than the current server time.
- Each challenge can be completed only once per match.
- Submitted code is never executed.
- The eighth unique successful solve immediately completes the match with a non-Mafia victory.

Answer submissions are processed under the room's exclusive database lock to prevent duplicate completion, conflicting updates, and duplicate scoring.

Solving both challenges advances the game before the challenge deadline when the applicable completion conditions are met.

Each room uses only the ten challenges belonging to its selected deck. Submitting an identifier from another deck returns `404 CHALLENGE_NOT_FOUND`.

### Challenge Formats and Optional Shared-Tries Rule

The application supports three answer formats.

| Format | Validation |
|---|---|
| `TEXT` | Normalized text comparison |
| `NUMBER` | Numerical value comparison |
| `CHOICE` | Case-insensitive option identifier comparison |

Challenge definitions can include the following additional fields:

- `answer_type`
- `title`
- `background`
- `code`
- `options`
- `hint`
- `category`
- `difficulty`
- `explanation`
- `correct_answer`

Display fields are exposed through an explicit response allowlist. Raw private answer-key objects are not returned.

Correct answers and explanations are available only for eligible solved or closed cards while the challenge window remains active.

During hide-clue sabotage, the escape challenge's background, hint, and code are also concealed.

Cards include `tries_left` and `you_tried`. The board includes the active `try_rule`.

Malformed numerical or multiple-choice submissions return `422 INVALID_ANSWER` without consuming an attempt or applying a time penalty.

The answer response also supports `tries_left` and `already_solved`.

### Challenge Attempt Configuration

The default configuration is:

```text
CODEMAFIA_CHALLENGE_TRY_RULE=PER_PLAYER
```

| Rule | Behavior |
|---|---|
| `PER_PLAYER` | Three attempts per player per challenge. |
| `TEAM_SHARED` | Two shared team attempts for multiple-choice challenges, three for other challenges, and a maximum of one attempt per player. |

The `TEAM_SHARED` rule is implemented for optional testing but remains disabled by default pending team agreement.

Under the optional shared-tries rule, a valid correct submission to an already-solved challenge during the active window returns `already_solved: true` without awarding additional points or completing the challenge again.

### Data Lab Deck

The Data Lab deck contains ten numerical and multiple-choice challenges.

It can be added to a compatible database using:

```bash
python -m backend.app.db seed-deck DATA_LAB
```

Data Lab challenge answers are publicly available in the repository. Therefore, this deck is restricted to private rooms and is not used for public matchmaking.

Classic production challenge definitions remain separate from the public development fixtures.

## 7. Synchronized Game State

`GET /api/sessions/{code}/game`

Authentication: Valid member of a started room.

The game endpoint provides the server-authoritative gameplay state.

Before responding, the server applies applicable phase transitions based on persisted deadlines under the room lock.

The frontend retrieves the game state approximately once per second. Game polling also records player presence.

Abbreviated response:

```json
{
  "room_code": "AB7K9Q",
  "state_version": 12,
  "phase": "VOTING",
  "round": 3,
  "final_round": 5,
  "phase_started_at": "2026-12-09T18:09:05+00:00",
  "phase_deadline": "2026-12-09T18:09:35+00:00",
  "seconds_remaining": 21,
  "server_time": "2026-12-09T18:09:14+00:00",
  "solved_count": 5,
  "escape_target": 8,
  "solves": [
    {
      "challenge_id": "CM03",
      "player_id": "22222222-2222-4222-8222-222222222222",
      "points": 10
    }
  ],
  "chat_last_id": 42,
  "me": {
    "player_id": "22222222-2222-4222-8222-222222222222",
    "display_name": "Jiya",
    "is_host": true,
    "is_active": true,
    "role": "DETECTIVE"
  },
  "players": [
    {
      "player_id": "22222222-2222-4222-8222-222222222222",
      "display_name": "Jiya",
      "avatar_id": "pulse",
      "is_host": true,
      "is_active": true,
      "connected": true,
      "is_bot": false
    }
  ],
  "discussion": null,
  "voting": {
    "votes_cast": 2,
    "eligible_voters": 4,
    "has_voted": true,
    "my_vote": "44444444-4444-4444-8444-444444444444",
    "can_eliminate": true,
    "threshold": 3
  },
  "sabotage": null,
  "effects": {
    "time_reduced": false,
    "clue_hidden_until": null
  },
  "last_round": {
    "round": 2,
    "votes_cast": 3,
    "abstentions": 1,
    "eliminated_player_id": null,
    "elimination_round": false
  },
  "result": null
}
```

The complete response includes additional caller-specific ability and system-event information.

### Game State Fields

| Field | Purpose |
|---|---|
| `state_version` | Tracks shared gameplay state changes |
| `phase` | Current gameplay phase |
| `round` | Current round number |
| `phase_started_at` | Server-recorded phase start |
| `phase_deadline` | Persisted phase deadline |
| `seconds_remaining` | Remaining phase duration |
| `server_time` | Server time used for synchronization |
| `solved_count` | Number of unique completed challenges |
| `solves` | First successful challenge completions and associated points |
| `me` | Authenticated player's information and private role |
| `players` | Public player roster without secret roles |
| `discussion` | Discussion readiness information |
| `voting` | Vote counts, eligibility, majority threshold, and caller's own ballot |
| `sabotage` | Mafia-only sabotage availability |
| `effects` | Active public sabotage effects |
| `role_ability` | Caller-specific ability availability, options, eligible targets, and private receipt |
| `system_events` | Neutral public ability and recovery events |
| `chat_last_id` | Latest room message identifier |
| `last_round` | Previous round's voting and elimination summary |
| `result` | Final winning side and reason after completion |

Clients ignore responses older than the latest displayed state version.

Private Detective investigations do not increase the shared state version.

The public roster never includes unrevealed roles.

Voting information contains aggregate counts and the authenticated player's own ballot, not other players' individual votes.

During the sabotage phase, public effect fields do not reveal whether the Mafia has acted.

At `GAME_OVER`, the phase deadline and remaining time are null.

## 8. Voting

`POST /api/sessions/{code}/votes`

Authentication: Active member during the `VOTING` phase.

Request:

```json
{
  "round": 3,
  "candidate_player_id": "44444444-4444-4444-8444-444444444444"
}
```

To abstain:

```json
{
  "round": 3,
  "abstain": true
}
```

Successful response — HTTP 200:

```json
{
  "accepted": true,
  "round": 3,
  "phase": "VOTING",
  "state_version": 13
}
```

The returned phase reflects the state after processing the vote. The final ballot may advance the match to round results or game over.

Voting rules:

- Each eligible player can submit one final ballot per round.
- Players can vote only for another active player.
- Rounds one and two record suspicion without elimination.
- Rounds three through five require a strict majority of active players.
- The majority threshold is `floor(active_players / 2) + 1`.
- Abstentions do not reduce the majority threshold.
- Tied votes and insufficient majorities eliminate nobody.
- Missing votes are treated as abstentions when the phase ends.
- Eliminated players cannot vote or become eligible voting candidates.

Invalid candidates, duplicate votes, outdated rounds, and unauthorized requests are rejected.

### Skip Discussion

`POST /api/sessions/{code}/discussion/ready`

Authentication: Active member during the `DISCUSSION` phase.

Request:

```json
{
  "round": 3,
  "ready": true
}
```

Setting `ready` to `false` withdraws readiness while the phase remains active.

Successful response:

```json
{
  "accepted": true,
  "round": 3,
  "ready": true,
  "phase": "DISCUSSION",
  "state_version": 13
}
```

Discussion advances early only when all eligible active human players indicate readiness.

Repeated identical readiness requests are harmless.

## 9. Room Text Chat

### Retrieve Messages

`GET /api/sessions/{code}/chat?after=<message_id>`

Authentication: Valid room-member token.

The endpoint supports private and public rooms from the waiting phase through final results.

It returns up to 200 messages after the provided cursor, ordered from oldest to newest. Without a cursor, it returns the latest 200 messages.

Abbreviated response:

```json
{
  "messages": [
    {
      "message_id": 42,
      "player_id": "22222222-2222-4222-8222-222222222222",
      "display_name": "Jiya",
      "avatar_id": "orbit",
      "is_bot": false,
      "text": "Check CM04",
      "sent_at": "2026-12-09T18:09:14+00:00"
    }
  ],
  "players": [
    {
      "player_id": "22222222-2222-4222-8222-222222222222",
      "display_name": "Jiya",
      "avatar_id": "orbit",
      "is_bot": false,
      "is_active": true
    }
  ],
  "can_send": true,
  "voice_enabled": true
}
```

The response includes room communication permissions and a public player roster without secret roles.

System-generated messages have null player identity, name, and avatar fields.

Messages retain the sender's recorded display information if a waiting player leaves.

### Send Message

`POST /api/sessions/{code}/chat`

Authentication: Active room member.

Request:

```json
{
  "client_id": "<UUID>",
  "text": "Check CM04"
}
```

Successful response — HTTP 201 — returns the stored message.

Chat rules:

- Messages must contain between 1 and 300 characters after sanitization.
- Whitespace is normalized.
- Control characters and text-direction overrides are removed.
- Messages remain isolated to their room.
- Repeated client message IDs return the original message rather than creating duplicates.
- The rate limit is five messages per player within ten seconds.
- Eliminated players can read room messages but cannot submit new messages.

Only the server can create system messages.

Errors include invalid credentials, insufficient permissions, invalid messages, and `CHAT_RATE_LIMITED`.

## 10. Sabotage

`POST /api/sessions/{code}/sabotage`

Authentication: Active Mafia during the `SABOTAGE` phase.

Request:

```json
{
  "round": 2,
  "action": "HIDE_CLUE"
}
```

Successful response:

```json
{
  "accepted": true,
  "round": 2,
  "action": "HIDE_CLUE",
  "remaining_sabotages": 1,
  "state_version": 7
}
```

Available actions:

| Action | Effect |
|---|---|
| `REDUCE_TIME` | Removes up to 30 seconds from the configured challenge duration without reducing it below 15 seconds. If the configured duration is already 15 seconds or less, no time is removed. |
| `HIDE_CLUE` | Conceals the escape challenge clue for the first 30 seconds of the challenge phase. |

The Mafia can use sabotage once per round and up to three times per match.

Passing does not consume sabotage usage.

The server does not publicly disclose the sabotage actor.

Invalid roles, exceeded usage limits, incorrect phases, outdated rounds, and unauthorized requests are rejected.

## 11. Role Abilities

`POST /api/sessions/{code}/role-abilities`

Authentication: Active room member with the required role.

The request includes:

- `round`
- `action`
- `request_id`
- `target_player_id`, only for Detective investigation

Example:

```json
{
  "round": 3,
  "action": "INVESTIGATE",
  "request_id": "55555555-5555-4555-8555-555555555555",
  "target_player_id": "44444444-4444-4444-8444-444444444444"
}
```

| Action | Required Role | Effect |
|---|---|---|
| `INVESTIGATE` | Detective | Privately determine whether another active player is the Mafia |
| `RECOVER_CLUE` | Hacker | Restore a currently hidden escape clue |
| `RESTORE_TIME` | Hacker | Restore time actually removed by Mafia sabotage |
| `EXTEND_TIME` | Civilian | Add 15 seconds to the shared challenge timer |

The Detective can investigate once per match during Discussion from round three.

The Hacker can use one recovery action per match during an active Challenge phase.

The Civilian can extend time once per match during an active Challenge phase.

The server validates the authenticated role, round, phase, target, active status, remaining usage, and applicable clock.

A successful private receipt includes the action, round, applicable time adjustment, and private investigation result where relevant.

A Detective investigation contains the target player's ID, display name, and `is_mafia` result.

Identical retries using the same request UUID return the original receipt while the player remains active in an ongoing match.

An incompatible changed request using the same UUID can return `ABILITY_REQUEST_CONFLICT`.

Rejected requests do not consume ability usage.

Abilities do not award points. Public support events do not reveal the identity of the player who performed the action.

Support abilities cannot reopen completed or expired challenge windows.

Additional gameplay details are available in the role abilities documentation.

## 12. Phase Advancement

Phase advancement is handled internally by the server. There is no public `/advance` endpoint.

The server uses persisted deadlines and validated gameplay actions to determine phase transitions under the room lock.

Early transitions occur when the applicable gameplay completion conditions are satisfied, including:

- Completing both challenges in the current round.
- Reaching the eight-challenge escape threshold.
- Completing discussion readiness.
- Completing voting.
- Satisfying a winning condition.

No individual player, including the host, can arbitrarily advance a gameplay phase.

The server remains responsible for synchronization, deadline enforcement, and final game outcomes.

## 13. Match Results

`GET /api/sessions/{code}/results`

Authentication: Valid room member after `GAME_OVER`.

Abbreviated response:

```json
{
  "session_id": "11111111-1111-4111-8111-111111111111",
  "winner": "NON_MAFIA",
  "reason": "MAFIA_ELIMINATED",
  "solved_count": 5,
  "final_round": 3,
  "completed_at": "2026-12-09T18:09:35Z",
  "players": [
    {
      "player_id": "22222222-2222-4222-8222-222222222222",
      "role": "DETECTIVE",
      "score": 110,
      "is_bot": false
    },
    {
      "player_id": "44444444-4444-4444-8444-444444444444",
      "role": "MAFIA",
      "score": 0,
      "is_bot": true
    }
  ]
}
```

### Winning Conditions

| Reason | Winning Side |
|---|---|
| `ESCAPED` | Non-Mafia |
| `MAFIA_ELIMINATED` | Non-Mafia |
| `MAFIA_PARITY` | Mafia |
| `ROUND_LIMIT` | Mafia |

### Scoring

- Each player belonging to the winning side receives 100 points.
- Each unique challenge first solved by a player awards 10 points.
- Duplicate successful submissions do not award additional points.
- Role abilities do not award points.

Final scores and match results are persisted in PostgreSQL.

All player roles are revealed after the match ends.

Requests made before completion return `409 GAME_NOT_OVER`.

### Match History

The frontend's `/history` route retrieves completed results using saved room credentials.

Each completed match is retrieved through its authenticated results endpoint.

The application does not provide a public match-history index, global user account system, or cross-device credential recovery.

Completed-room retention and cleanup are handled through database administration procedures.

## 14. Public Matchmaking

Public matchmaking allows players to join an available public room without entering a private room code.

Public rooms always use the Classic challenge deck.

| Method and Endpoint | Purpose |
|---|---|
| `POST /api/sessions/matchmaking` | Find or create a public waiting seat |
| `GET /api/sessions/{code}/matchmaking` | Retrieve matchmaking state and refresh presence |
| `POST /api/sessions/{code}/ready` | Update player readiness |
| `POST /api/sessions/{code}/leave` | Release a waiting seat |

### Find Public Match

`POST /api/sessions/matchmaking`

The client supplies a private, URL-safe search bearer credential generated from 32 random bytes.

Request:

```json
{
  "display_name": "Player"
}
```

Successful response — HTTP 201 — returns registration information for a public waiting seat.

Repeating a search with the same credential returns the existing waiting seat. A consumed search credential returns HTTP 410.

The public matchmaking and private room creation routes share a limit of 30 requests per minute per client address per API process.

### Matchmaking State

`GET /api/sessions/{code}/matchmaking`

Authentication: Valid room-member token.

Returns the current phase, room capacity, player names, identifiers, bot indicators, presence, readiness, server time, and countdown deadline when applicable.

While the room is waiting, requests also refresh presence and may trigger bot filling or automatic start.

### Player Readiness

`POST /api/sessions/{code}/ready`

Request:

```json
{
  "ready": true
}
```

Setting readiness to true requires four allocated seats.

The endpoint returns the updated matchmaking state.

When all applicable readiness conditions are satisfied, the automatic match-start countdown begins.

### Leave Waiting Room

`POST /api/sessions/{code}/leave`

Authentication: Valid room-member token.

Successful response: HTTP 204.

This endpoint releases a waiting seat.

During an active match, the frontend retains the original player seat for reconnection instead of releasing it through this endpoint.

Public rooms cannot be entered through private room-code registration.

## 15. Voice Signaling

CodeMafia uses WebRTC for voice communication and WebSockets for signaling.

Gameplay continues to use the REST API.

### WebSocket Connection

Production:

```text
wss://<api-host>/api/sessions/{code}/voice
```

Local development:

```text
ws://<api-host>/api/sessions/{code}/voice
```

The client must send its authentication credential in the first message within five seconds.

```json
{
  "type": "auth",
  "token": "<private seat token>"
}
```

The browser origin must match the configured backend CORS origins.

Only eligible active human members can establish voice signaling connections. Voice availability also depends on room configuration and the presence of at least two eligible human participants.

Automated bots do not participate in voice communication.

### Signaling Messages

| Message Type | Purpose |
|---|---|
| `auth` | Authenticate the WebSocket connection |
| `welcome` | Return caller identity, peers, ICE settings, and relay configuration |
| `offer` | Send an audio-only WebRTC offer |
| `answer` | Respond to a WebRTC offer |
| `ice` | Exchange ICE candidate information |
| `mute` | Update microphone mute status |
| `joined` | Announce an eligible participant connection |
| `left` | Announce a participant disconnection |
| `unavailable` | Indicate unavailable communication |
| `ping` | Connection health request |
| `pong` | Connection health response |
| `relay_unavailable` | Indicate unavailable required relay infrastructure |
| `ended` | Indicate that signaling eligibility has ended |

Relayed SDP and ICE messages include a server-assigned sender identity.

Clients cannot select or impersonate another authenticated sender.

### Voice Connection Limits

- Maximum frame size: 12 KiB.
- Maximum frame frequency: 80 frames per ten seconds per connection.
- Voice signaling is isolated to authenticated room participants.
- Microphone access requires browser permission.
- Public voice requires relay-only communication in production.
- Gameplay remains available when voice communication is unavailable.

Direct private-room WebRTC connections may expose network addresses to other participants and can fail on restrictive networks.

Audio is not recorded by the application.

### WebSocket Close Codes

| Code | Meaning |
|---|---|
| `1008` | Connection refused or signaling eligibility ended |
| `4001` | Another browser tab took over the same player seat |
| `1011` | Temporary service failure that may be retried |

The frontend supports automatic reconnection and a manual Reconnect Voice option.

Production voice configuration and relay infrastructure are described in the [Deployment Guide](docs/DEPLOYMENT.md).

## 16. Communication Reports

`POST /api/sessions/{code}/voice/reports`

Authentication: Valid room-member token.

Example request:

```json
{
  "player_id": "<reported human player UUID>",
  "category": "HARASSMENT",
  "channel": "TEXT"
}
```

Successful response — HTTP 201:

```json
{
  "received": true
}
```

Supported report categories:

- `HARASSMENT`
- `HATE`
- `THREATS`
- `OTHER`

Supported channels:

- `TEXT`
- `VOICE`

The default channel is `VOICE`.

The application stores one report per reporter and reported player within a room.

Text reports may reference human players who previously posted messages in the room and subsequently left.

Reports remain associated with the room and preserve the relevant participant information.

Moderation records are intended for authorized operator review. Reports represent allegations and do not automatically establish misconduct.

## 17. Security and Data Integrity

The API follows server-authoritative gameplay and room-specific authorization.

| Security Area | Implementation |
|---|---|
| Authentication | Private room-specific bearer credentials |
| Authorization | Server-validated room membership, roles, active status, and host permissions |
| Role Privacy | Players receive only their authorized private role information before game completion |
| Challenge Privacy | Raw answer-key objects and open challenge solutions are not exposed |
| Private Production Content | Classic release challenge definitions remain outside the public repository and frontend bundles |
| Input Validation | Request fields, formats, identifiers, and gameplay actions are validated |
| Concurrency | Room-level database locking protects simultaneous gameplay actions |
| Duplicate Protection | Applicable requests and challenge completions prevent repeated effects or scoring |
| Persistence | PostgreSQL transactions preserve gameplay state and completed results |
| Error Handling | Safe error responses exclude internal exceptions and sensitive information |
| Communication Privacy | Room-isolated chat and authenticated voice signaling |
| Rate Limiting | Request size, matchmaking, chat, and signaling restrictions |
| Transport Security | HTTPS and secure WebSockets in production |

The application does not execute submitted challenge code.

Private tokens, database credentials, and production challenge files must remain outside the public repository.

Data Lab answers are publicly available by design, which is why the deck is restricted to private rooms.

These safeguards support the current application but do not constitute a comprehensive independent security audit.

## Related Documentation

- [Main README](README.md)
- [Game Specification](SPECIFICATION.md)
- [Database Documentation](DATABASE.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Game and Technical Decisions](docs/DECISIONS.md)
- [MVP Verification](docs/MVP_VERIFICATION.md)
- [Quality Assurance and Testing](docs/QA_CHECKLIST.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Team Contributions and AI-Assisted Development](docs/CONTRIBUTIONS_AND_AI_USE.md)

The API contract, frontend types, backend response models, and game specification should remain consistent whenever gameplay rules or application functionality change.