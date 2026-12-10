# CodeMafia — API and signaling contract

## Status, conventions, and types

All endpoints below are **IMPLEMENTED** in `backend.app.main:create_app`, backed by
PostgreSQL: sessions (create/join/lobby/start), caller-private `/state`, the
synchronized `/game` snapshot, challenges/answers, votes, sabotage, results,
public matchmaking, room chat, role abilities, voice signaling and reports, and the
challenge deck list. `GET /health` returns
`{"status":"ok","database":"ok","schema_version":12}` after an
actual SQL query, or a safe 503 error when the database/schema is unavailable.
See the [implemented rules](SPECIFICATION.md) and [team sign-off record](docs/DECISIONS.md).

Base path `/api`; JSON bodies; opaque UUID strings for IDs; UTC ISO 8601 timestamps
for timestamps. Use HTTPS outside local development. Clients send
`Authorization: Bearer <player_token>` for protected HTTP endpoints. For voice,
the [signaling connection](#online-matchmaking-and-voice) receives the credential
in its first frame. Keep tokens out of URLs. Room codes identify rooms, and the
server derives role and host privileges from authenticated state.
Frontend types must follow the response shape, not infer private database fields.

| Type | Representation |
|---|---|
| Session/player ID | UUID string |
| Challenge ID | Stable server string CM01 through CM10 |
| RoomCode | Six ASCII uppercase letters/digits. Generated codes exclude I, O, 0 and 1. |
| PlayerToken | 43 URL-safe characters encoding 32 random bytes; private, returned once |
| DisplayName | Trimmed Unicode text, 1–40 characters, without control or format characters |
| AvatarId | `orbit`, `circuit`, `pulse`, `signal`, `beacon`, or `wave`. Defaults to `orbit` |
| Phase | WAITING, SABOTAGE, CHALLENGE, DISCUSSION, VOTING, ROUND_RESULTS, GAME_OVER |
| Role | MAFIA, DETECTIVE, HACKER, CIVILIAN |
| Round | 0 while waiting; 1–5 while playing |
| Winner | NON_MAFIA, MAFIA, or null before completion |

Registration names are non-unique labels; identities are unique UUID/token pairs.
Private room creation, private join and public search accept optional `avatar_id`.
Lobby, game and result rosters expose it. The server treats it as a display
preference independent of the caller's identity, authorization and role.
Private registration POST retries create new identities. Public matchmaking retries use a client-generated search credential and return the same waiting seat.
The frontend uses sessionStorage for the current tab's seat and localStorage
for up to four recent seats. Reload and explicit rejoin reuse the original
credential. See the [reconnect rules](SPECIFICATION.md#reconnect-synchronization-and-stale-clients).

Session bodies reject unknown fields, wrong types, missing required fields, and
invalid names. Room codes are case sensitive; no silent lowercase conversion.
All session responses, including errors, use `Cache-Control: no-store`.

## One error envelope

```json
{"error":{"code":"ROOM_FULL","message":"The room already has four players.","details":{}}}
```

`code` is a stable string, `message` is safe human-readable text, `details` is an
object. Validation details contain field locations/types, never supplied input.
401 responses include `WWW-Authenticate: Bearer`. SQL, internal exception text,
raw tokens, private roles, and answer keys must not appear in errors.

| HTTP | Session error code(s) | Meaning |
|---|---|---|
| 400 | HTTP_ERROR | Malformed HTTP/body encoding; sanitized protocol failure |
| 401 | UNAUTHORIZED | Missing, malformed, unknown, or tampered player token |
| 403 | NOT_ROOM_MEMBER, HOST_ONLY | Cross-room access or non-host start |
| 404 | ROOM_NOT_FOUND | Validly formatted room code not found |
| 409 | ROOM_FULL, ALREADY_JOINED, GAME_ALREADY_STARTED, FOUR_PLAYERS_REQUIRED, INACTIVE_PLAYERS, ROLES_ALREADY_ASSIGNED, STATE_CONFLICT | Capacity or lifecycle conflict |
| 413 | REQUEST_TOO_LARGE | Body exceeds the configured limit, including streamed bodies |
| 422 | INVALID_REQUEST, INVALID_ROOM_CODE | Invalid body or code format |
| 500 | ROOM_CREATION_FAILED, IDENTITY_CREATION_FAILED, PERSISTENCE_ERROR, ROLE_UNAVAILABLE, INTERNAL_ERROR | Retry budget exhausted, persistence failure, or unexpected failure |
| 503 | SERVICE_UNAVAILABLE | Health query or required schema is unavailable |

Gameplay errors use the same envelope: GAME_NOT_STARTED, WRONG_PHASE, STALE_STATE,
PLAYER_ELIMINATED, CHALLENGE_NOT_FOUND, CHALLENGE_RESOLVED, TIME_EXPIRED,
ATTEMPT_LIMIT, INVALID_ANSWER, CANDIDATE_NOT_FOUND, INELIGIBLE_CANDIDATE,
DUPLICATE_VOTE, MAFIA_ONLY, SABOTAGE_LIMIT, INVALID_SABOTAGE, GAME_NOT_OVER,
INVALID_MESSAGE (422) and CHAT_RATE_LIMITED (429).
**STALE_STATE (409)** means the client acted for a round the server has already left;
the client must refetch `/game` and never retry the old action automatically.
400 is reserved for malformed HTTP/protocol requests; session body parsing uses
HTTP_ERROR; the shared application also uses safe envelopes for 404/405/500.

## 1. Create room — IMPLEMENTED

`POST /api/sessions` — public. Body:

```json
{"display_name":"Jiya","avatar_id":"pulse","challenge_deck":"DATA_LAB"}
```

`challenge_deck` is optional: omitted means `STANDARD` (the Classic deck). The deck is
fixed for the room's whole match. Public matches always use `STANDARD`.

201 response (`Registration`):

```json
{
  "session_id":"11111111-1111-4111-8111-111111111111",
  "room_code":"AB7K9Q",
  "player_id":"22222222-2222-4222-8222-222222222222",
  "player_token":"<private token returned only to this client>",
  "is_host":true,
  "phase":"WAITING",
  "player_count":1
}
```

Token above is an illustrative placeholder, never a usable credential. Fields:
IDs/code/token strings; `is_host` boolean; `phase` literal WAITING;
`player_count` integer 1. Room+host persist in one transaction. The production
unique index arbitrates code conflicts; the service retries bounded candidates.
Errors: 422 INVALID_REQUEST (including an unknown deck ID); 409 DECK_UNAVAILABLE (a
known deck that is not seeded on this server); 500
ROOM_CREATION_FAILED/PERSISTENCE_ERROR/INTERNAL_ERROR.

### Challenge decks

`GET /api/challenge-decks` — public, no credentials. Lists the decks a host can choose,
in display order. A deck appears only once it is seeded (see [DATABASE.md](DATABASE.md)).
It lives outside `/api/sessions`, so loading the home page never touches session routes.

```json
{"decks":[
  {"id":"STANDARD","name":"Classic","description":"The original CodeMafia challenges: short coding questions and escape clues."},
  {"id":"DATA_LAB","name":"Data Lab","description":"Multiple-choice and number puzzles about data science, code and logic, by Gabriella."}
]}
```

## 2. Join room — IMPLEMENTED

`POST /api/sessions/{code}/join` — public registration, not reconnect. Body:

```json
{"display_name":"Priyanshi"}
```

201 response has exactly `Registration` fields:

```json
{
  "session_id":"11111111-1111-4111-8111-111111111111",
  "room_code":"AB7K9Q",
  "player_id":"44444444-4444-4444-8444-444444444444",
  "player_token":"<new private token returned only to this client>",
  "is_host":false,
  "phase":"WAITING",
  "player_count":2
}
```

The response contains a new private token/player ID, the existing session/code,
`is_host:false`, `phase:"WAITING"`, and count 2–4.
No client can choose an identity, token, permissions, or role. Joining checks
WAITING and capacity under the same exclusive room lock used for start.
Errors: 422 input/code; 404 ROOM_NOT_FOUND; 409 ROOM_FULL/GAME_ALREADY_STARTED;
500 IDENTITY_CREATION_FAILED/PERSISTENCE_ERROR/INTERNAL_ERROR. A full or started
room never creates a partial player. Duplicate display names alone are permitted.

## 3. Lobby — IMPLEMENTED

`GET /api/sessions/{code}` — valid member token. No body. 200 response:

```json
{
  "room_code":"AB7K9Q",
  "phase":"WAITING",
  "host_player_id":"22222222-2222-4222-8222-222222222222",
  "players":[
    {"player_id":"22222222-2222-4222-8222-222222222222","display_name":"Jiya","is_host":true,"is_active":true,"is_bot":false}
  ],
  "player_count":1,
  "capacity":4,
  "challenge_deck":"STANDARD",
  "challenge_deck_name":"Classic"
}
```

`players` includes the listed public fields. Every member sees the room's deck. Counts are integers and capacity is
literal 4. A consistent phase/member snapshot is required. Lobby
works after start. Role revelation at GAME_OVER uses the results endpoint.
Errors: 401, 403 NOT_ROOM_MEMBER, 404, 422, 500.
Invalid credentials are rejected before looking up room existence.

## 4. Start — IMPLEMENTED

`POST /api/sessions/{code}/start` — host's valid member token. Required body:

```json
{}
```

200 response:

```json
{"room_code":"AB7K9Q","phase":"SABOTAGE","round":1,"player_count":4,"my_role":"DETECTIVE"}
```

Phase/round/count are literal SABOTAGE/1/4; `my_role` is the host's own Role.
Exactly four active players, WAITING, no preexisting roles, and host ownership
are required. Securely shuffled assignments contain each role exactly once.
Four role rows and the phase/round/status update commit together. Repeated start
returns 409 and never reveals or reassigns roles. No other player role is sent.
Every member retrieves their own role through the implemented `/state` route below.
Errors: 401; 403 NOT_ROOM_MEMBER/HOST_ONLY; 404; 409 as listed; 422; 500.

## 5. Caller-private state — IMPLEMENTED (CM-12-JI-1)

`GET /api/sessions/{code}/state` — requires the requesting player's bearer token.
There is no client-selectable player ID. Query/header identity hints never replace
the authenticated identity. The server checks room membership and queries only
that player's assignment while holding the shared session lock.

200 after start:

```json
{"room_code":"AB7K9Q","phase":"SABOTAGE","round":1,"my_player_id":"22222222-2222-4222-8222-222222222222","my_role":"DETECTIVE"}
```

The five fields above are the complete current allowlist. Role is one of MAFIA,
DETECTIVE, HACKER, CIVILIAN. While WAITING, `round` is 0 and `my_role` is null.
After start it is that caller's immutable assignment. GET never registers another
player, reassigns roles, or changes capacity; refresh/resume reuse the retained
credential. A missing assignment after start is a safe 500 ROLE_UNAVAILABLE,
never a fallback to another player's role. Database errors use PERSISTENCE_ERROR.

Never include other player IDs/assignments, credentials, hashes or answer keys.
This endpoint stays caller-private even at GAME_OVER. It returns no-store,
Pragma: no-cache and Vary: Authorization (plus Origin when CORS requires it).
Errors: 401 missing/malformed/unknown credential; 403 NOT_ROOM_MEMBER; 404
ROOM_NOT_FOUND; 422 invalid room code; 500 unavailable role/persistence/internal.

This five-field slice stays stable for compatibility; the full synchronized game
state is `GET /game` (section 7).

### Rejoin and duplicate join policy (CM-12-JI-3)

Resume means reading the existing seat with its original bearer token, including
a direct refresh of the role URL. The UI offers **Reconnect to a game** and routes a join
for the same retained room back to that seat without posting a registration.
If POST `/join` includes an existing same-room bearer credential, it returns
409 ALREADY_JOINED before changing membership, even after start. Invalid provided
credentials return 401; another room's credential returns 403. They never fall
back to anonymous registration. Anonymous registration still creates a new
identity, subject to capacity/phase checks. Display names remain non-unique;
matching a name cannot authenticate a returning player or recover their role.
Losing the tab's token is not account recovery and grants no private access.

## 6. Challenges and answers — IMPLEMENTED COMPONENT (Gabriella, Week 12)

`GET /api/sessions/{code}/challenges` — authenticated member of a started room.
Serves only the current round's pair (CODING first, then ESCAPE). Responses omit
answer keys and player submissions. The engine sets the shared deadline when
CHALLENGE opens. Prompts are redacted outside that window, and the escape prompt
is redacted during HIDE_CLUE.

```json
{"room_code":"AB7K9Q","phase":"CHALLENGE","round":1,"solved_count":0,
 "escape_target":8,"total_challenges":10,
 "deadline":"2026-11-19T18:02:00+00:00","seconds_remaining":120,
 "challenges":[{"challenge_id":"CM01","type":"CODING","prompt":"What integer...","status":"OPEN","attempts_left":3},
               {"challenge_id":"CM02","type":"ESCAPE","prompt":"A Caesar cipher...","status":"OPEN","attempts_left":3}],
 "winner":null}
```

With the default try rule, `status` is SOLVED once anyone solves it, OPEN while
CHALLENGE time remains, and CLOSED otherwise. `attempts_left` is the caller's
own count. `deadline` and `seconds_remaining` are null before the round's CHALLENGE phase. `winner` is
read from `results` only in GAME_OVER. Errors: 401; 403 NOT_ROOM_MEMBER;
404 ROOM_NOT_FOUND; 409 GAME_NOT_STARTED; 422 INVALID_ROOM_CODE; 500.

`POST /api/sessions/{code}/answers` — active authenticated member, CHALLENGE phase.

```json
{"challenge_id":"CM01","answer":"12","round":1}
```

`round` is optional; when sent and it differs from the server's round the answer is
rejected with 409 STALE_STATE before any attempt is recorded.

200 response:

```json
{"challenge_id":"CM01","correct":true,"solved_count":3,"escape_target":8,
 "attempts_left":2,"penalty_seconds":0,"deadline":"2026-11-19T18:02:00+00:00",
 "seconds_remaining":87,"phase":"CHALLENGE","winner":null}
```

Agreed policy (team, Dec 1): the answer is
1–2000 characters and is compared after normalizing both sides (Week 14,
`backend/app/challenges/matching.py`): capitals and extra spaces are ignored,
numbers compare by value (`12` = `12.0` = `+12`), and comma lists compare item by
item (`1, 2, 4` = `1,2,4`); at most three
attempts per player per challenge; a wrong answer subtracts 15 seconds from the
round's shared deadline, never earlier than now; a challenge is completed at most
once per match; the eighth unique solve stores a NON_MAFIA result and moves the
room to GAME_OVER in the same transaction. Submitted code is never executed.
All answers serialize on the room's exclusive lock. Errors: 401;
403 NOT_ROOM_MEMBER/PLAYER_ELIMINATED; 404 ROOM_NOT_FOUND/CHALLENGE_NOT_FOUND
(unknown, or not in the current round); 409 GAME_NOT_STARTED/WRONG_PHASE/
CHALLENGE_RESOLVED/TIME_EXPIRED/ATTEMPT_LIMIT/STATE_CONFLICT; 422 INVALID_ANSWER/
INVALID_REQUEST/INVALID_ROOM_CODE; 500. No answer-key echo.

Integration notes: the round engine (section 7) creates each round's shared timer
when CHALLENGE opens (shortened by REDUCE_TIME) and closes CHALLENGE early when both
challenges are solved. During a HIDE_CLUE window the board replaces the ESCAPE prompt
with a placeholder and sets `clue_hidden_until` (UTC ISO timestamp, otherwise null).
The game snapshot and gameplay actions drive ordinary round transitions. The
answer endpoint can end the match immediately on the eighth solve.

Each room plays the ten challenges of its deck: one CODING and one ESCAPE challenge per
round. The board and answers only ever use the room's deck; a challenge ID from another
deck returns 404 `CHALLENGE_NOT_FOUND`.

### Challenge formats and the PROPOSED shared-tries rule (Gabriella, Dec 2026)

**Formats (additive, no schema change).** A challenge's private `answer_key` may also hold
`answer_type` (`TEXT` default, `NUMBER`, `CHOICE`), `options` (`[{id: "A", text}]`, CHOICE only),
and display fields `title`, `background`, `code`, `hint`, `category`, `difficulty`, plus a private
`explanation`. The seed loader validates them (`backend/app/challenges/formats.py`). Challenges
without them (CM01–CM10, the private release set) are unchanged.

While CHALLENGE is open, each board card adds (allow-listed; nothing else from `answer_key`):
`answer_type`, `title`, `background`, `code`, `options`, `hint`, `category`, `difficulty`,
`explanation` and `correct_answer`. The answer and explanation are available only
for a SOLVED or CLOSED card while the challenge window is active. During HIDE_CLUE,
the escape card's `background`, `hint` and `code` are also null. The board omits
these display fields after the window ends, except for `answer_type`. Cards also
include `tries_left` (null under `PER_PLAYER`) and `you_tried`. The board includes
`try_rule` (`PER_PLAYER` | `TEAM_SHARED`).

Answers: NUMBER answers compare by value; CHOICE answers are the option letter (capitals
ignored). A wrong-format answer (`six` for a number, `E` for A–D) gets **422 INVALID_ANSWER**
with a plain message: no attempt is recorded and no time is lost. (A bot's wrong guess is still
recorded as a wrong answer, as before.) The answer response adds `tries_left` and
`already_solved`.

**Try rule (setting `CODEMAFIA_CHALLENGE_TRY_RULE`, default `PER_PLAYER`).**
- `PER_PLAYER` (default): the team's agreed rule above, unchanged.
- `TEAM_SHARED` (**PROPOSED, needs team agreement before it's turned on**): the whole team
  shares 2 tries on CHOICE and 3 on other challenges, each player gets 1 try per challenge
  (409 `ALREADY_TRIED`), the card closes when the team's tries are used (409 `ATTEMPT_LIMIT`),
  and a correct answer to an already-solved challenge during the active window
  returns 200 with `already_solved: true` and no additional penalty or completion.

**Data Lab deck.** Gabriella's ten challenges (`backend/data/challenges-gabriella.json`,
IDs DL01–DL10) use these formats. `python -m backend.app.db seed-deck DATA_LAB` adds them
next to the standard deck, and hosts can then choose "Data Lab" for a private room. Their
answers are in this public repository, so the deck is offered for private rooms only and
is never the private release set.

## 7. Synchronized game state — IMPLEMENTED (round engine)

`GET /api/sessions/{code}/game` — authenticated member of a started room. Before the
response is built, the server locks the room and applies every phase transition whose
stored deadline has passed (see SPECIFICATION.md, "Engine model"). Polling every
second is the intended client behaviour; the poll also records presence.

```json
{"room_code":"AB7K9Q","state_version":12,"phase":"VOTING","round":3,"final_round":5,
 "phase_started_at":"2026-11-30T18:09:05+00:00","phase_deadline":"2026-11-30T18:09:35+00:00",
 "seconds_remaining":21,"server_time":"2026-11-30T18:09:14+00:00",
 "solved_count":5,"escape_target":8,
 "solves":[{"challenge_id":"CM03","player_id":"2222…","points":10}],"chat_last_id":42,
 "me":{"player_id":"2222…","display_name":"Jiya","is_host":true,"is_active":true,"role":"DETECTIVE"},
 "players":[{"player_id":"2222…","display_name":"Jiya","is_host":true,"is_active":true,"connected":true,"is_bot":false}],
 "discussion":null,
 "voting":{"votes_cast":2,"eligible_voters":4,"has_voted":true,"my_vote":"4444…","can_eliminate":true,"threshold":3},
 "sabotage":null,
 "effects":{"time_reduced":false,"clue_hidden_until":null},
 "last_round":{"round":2,"votes_cast":3,"abstentions":1,"eliminated_player_id":null,"elimination_round":false},
 "result":null}
```

- `state_version` increases on gameplay changes. A private investigation leaves
  the shared version alone. Clients ignore responses older than one already shown.
- `me.role` is the caller's own role only. `players` never contains roles.
- `voting` is present only in VOTING and contains counts plus the caller's own vote; who voted for
  whom is never returned. `votes_cast` counts completed ballots, including abstentions.
  `has_voted` with a null `my_vote` means the caller abstained.
- `discussion` (`ready_count`, `eligible_players`, `is_ready`) is present only in DISCUSSION.
- `solves` lists each validated first solve once. It has no answers and no roles.
- `chat_last_id` is the room's newest message ID. The shared room panel also reads
  the chat endpoint independently of the game screen.
- `last_round.votes_cast` counts votes against a candidate; `abstentions` counts skipped votes.
- `sabotage` (`remaining`, `used_this_round`, `can_act`) is present only for the Mafia.
- `role_ability` is scoped to the caller. It carries `remaining`, action `options`
  with eligibility codes, `eligible_target_ids` when an investigation can proceed,
  and the caller's `last_use` receipt while active. For Mafia it is null.
- `system_events` lists neutral public support and recovery events as
  `{round, action}` without identities, private data, or client IDs.
- `effects` are public once CHALLENGE starts. During SABOTAGE they are always false/null,
  so nobody can tell whether the Mafia acted.
- `phase_deadline`/`seconds_remaining` are null at GAME_OVER; `result` holds
  `{"winner","reason"}` at GAME_OVER.

Errors: 401; 403 NOT_ROOM_MEMBER; 404 ROOM_NOT_FOUND; 409 GAME_NOT_STARTED;
422 INVALID_ROOM_CODE; 500 ROLE_UNAVAILABLE/PERSISTENCE_ERROR. Headers: no-store,
Pragma no-cache, Vary Authorization.

## 8. Voting — IMPLEMENTED

`POST /api/sessions/{code}/votes` — active member in VOTING.

```json
{"round":3,"candidate_player_id":"44444444-4444-4444-8444-444444444444"}
```

To skip the vote, send `{"round":3,"abstain":true}`. A body with both a candidate and
`abstain`, or with neither, is rejected with 422. An abstention is final, completes the
caller's ballot and does not change the majority.

200: `{"accepted":true,"round":3,"phase":"VOTING","state_version":13}`. `phase`
is the phase after the vote: ROUND_RESULTS or GAME_OVER if this was the last vote.
Rules: one immutable vote per voter per round; another active member only; rounds
1–2 never eliminate; rounds 3–5 eliminate at floor(active/2)+1 votes; ties/insufficient
votes eliminate nobody; missing votes abstain. Errors: 401; 403 NOT_ROOM_MEMBER/
PLAYER_ELIMINATED; 404 CANDIDATE_NOT_FOUND/ROOM_NOT_FOUND; 409 GAME_NOT_STARTED/
WRONG_PHASE/STALE_STATE/INELIGIBLE_CANDIDATE/DUPLICATE_VOTE; 422 INVALID_REQUEST
(`round` must be an integer 1–5); 500.

### Skip Discussion

`POST /api/sessions/{code}/discussion/ready` — active member in DISCUSSION.
Body: `{"round":3,"ready":true}` (`false` withdraws it; repeating is harmless).
200: `{"accepted":true,"round":3,"ready":true,"phase":"DISCUSSION","state_version":13}`.
`phase` is VOTING when this was the last active human to agree. Errors: 401; 403
NOT_ROOM_MEMBER/PLAYER_ELIMINATED; 404; 409 GAME_NOT_STARTED/WRONG_PHASE/STALE_STATE; 422.

### Room chat

`GET /api/sessions/{code}/chat?after=<message_id>` — any authenticated member of the
public or private room, from waiting through final results, including eliminated
players. Returns up to 200 messages after the cursor, oldest first. Without a
cursor it returns the newest 200. It also gives the caller's send permission,
the room's voice flag and its roster without roles.

```json
{"messages":[{"message_id":42,"player_id":"2222…","display_name":"Jiya","avatar_id":"orbit","is_bot":false,"text":"Check CM04","sent_at":"2026-12-03T18:09:14+00:00"}],"players":[{"player_id":"2222…","display_name":"Jiya","avatar_id":"orbit","is_bot":false,"is_active":true}],"can_send":true,"voice_enabled":true}
```

System messages have null player ID, name, and avatar. Only the server can create
them. Messages preserve the sender’s display details if that waiting seat leaves.

`POST /api/sessions/{code}/chat` — active member in the room, including while waiting
or after the game ends. Body:
`{"client_id":"<UUID>","text":"Check CM04"}`. 201 returns the stored message. Repeating a
`client_id` returns the original message instead of posting again. Whitespace is
collapsed, control and text-direction override characters are removed, and 1–300
characters must remain. The limit is five messages per player in ten seconds. Errors:
401; 403 NOT_ROOM_MEMBER/PLAYER_ELIMINATED; 404; 422
INVALID_MESSAGE/INVALID_REQUEST; 429 CHAT_RATE_LIMITED.

## 9. Sabotage — IMPLEMENTED (Michael's validation + engine)

`POST /api/sessions/{code}/sabotage` — active Mafia in SABOTAGE.

```json
{"round":2,"action":"HIDE_CLUE"}
```

200: `{"accepted":true,"round":2,"action":"HIDE_CLUE","remaining_sabotages":1,"state_version":7}`.
Actions: REDUCE_TIME (−30 s on this round's challenge window, minimum 15 s) or
HIDE_CLUE (escape prompt hidden for the first 30 s of this round's CHALLENGE). One
per round, three per match; no action is a pass. The actor is never broadcast.
Errors: 401; 403 MAFIA_ONLY/PLAYER_ELIMINATED/NOT_ROOM_MEMBER; 404; 409 WRONG_PHASE/
STALE_STATE/SABOTAGE_LIMIT/GAME_NOT_STARTED; 422 INVALID_REQUEST (unknown action);
500.

### Investigation, recovery, and emergency support

`POST /api/sessions/{code}/role-abilities` authenticates one room seat. Supply
`round`, `action`, and a unique UUID `request_id`. Supply a UUID
`target_player_id` only for `INVESTIGATE`. Valid actions are `INVESTIGATE`,
`RECOVER_CLUE`, `RESTORE_TIME`, and `EXTEND_TIME`. The game engine chooses the
current phase, actor, active target, and amount.

The private 200 receipt includes `action`, `round`, `seconds_added` for timer
changes, and `investigation` for the Detective only. An investigation contains
`player_id`, `display_name`, and `is_mafia`. Retries with the same UUID and
payload return the original receipt while the actor remains active in an
ongoing match. A changed payload with the same UUID returns
`ABILITY_REQUEST_CONFLICT` when the requested action belongs to that role.

Errors include 401 for credentials, 403 for membership, wrong role or
elimination, 409 for stale rounds, used abilities, invalid phases, targets,
sabotage or closed clocks, and 422 for input fields that do not match the
contract. All responses use `Cache-Control: no-store`. No public payload
reports an investigation.

## 10. Phase advancement — IMPLEMENTED INTERNALLY (no endpoint)

There is no `/advance` endpoint. Phase changes happen inside `GameService` whenever
any member reads `/game`, votes or sabotages, always from persisted deadlines under
the room lock. Nobody, including the host, can skip a deadline
alone. A discussion ends early only when every active human is ready. This replaces the
earlier proposal of a host-only advance request.

## 11. Results — IMPLEMENTED (Michael)

`GET /api/sessions/{code}/results` — room member after GAME_OVER.

```json
{
  "session_id":"11111111-1111-4111-8111-111111111111","winner":"NON_MAFIA",
  "reason":"MAFIA_ELIMINATED","solved_count":5,"final_round":3,
  "completed_at":"2026-11-30T18:09:35Z",
  "players":[
    {"player_id":"22222222-2222-4222-8222-222222222222","role":"DETECTIVE","score":110,"is_bot":false},
    {"player_id":"44444444-4444-4444-8444-444444444444","role":"MAFIA","score":0,"is_bot":true}
  ]
}
```

Reasons: ESCAPED | MAFIA_ELIMINATED | MAFIA_PARITY | ROUND_LIMIT. Each score is finalized in PostgreSQL at match end: 100 for the winning side and 10 per unique first solve. Display names come from `/game`. Errors: 401; 403; 404; 409 GAME_NOT_OVER;
422; 500.

The frontend `/history` route fetches completed results from this endpoint for each
saved seat using its own Authorization header. There is no public records index
or credential recovery API. Completed-room cleanup is a database administration command.

## Integration and model requirements

See the [architecture](docs/ARCHITECTURE.md#api-identity-and-persistence) for API
integration and the [database guide](DATABASE.md) for transaction guarantees.
The [verification evidence](docs/MVP_VERIFICATION.md) covers isolated unit,
real PostgreSQL, frontend and browser tests. Update this contract and the
[specification](SPECIFICATION.md) together when changing a rule.


## Online matchmaking and voice

| Method and path | Request | Response |
|---|---|---|
| POST `/api/sessions/matchmaking` | Private 43-character URL-safe bearer generated from 32 random bytes, plus `{"display_name":"Player"}` | 201 Registration for a public waiting seat. Reusing the bearer returns that same seat while it is waiting. A consumed search returns 410. |
| GET `/api/sessions/{code}/matchmaking` | Seat bearer | 200 with phase, four-seat capacity, current names, player IDs, bot indicators, presence and readiness, server time and nullable countdown deadline. While waiting, this also refreshes presence and can fill bot seats or trigger auto-start. |
| POST `/api/sessions/{code}/ready` | Seat bearer and `{"ready":true}` or `{"ready":false}` | 200 with the matchmaking snapshot. Setting ready to true requires four allocated seats. |
| POST `/api/sessions/{code}/leave` | Seat bearer | 204 while waiting. Skip this endpoint for active matches so the original seat can reconnect. |
| POST `/api/sessions/{code}/voice/reports` | Seat bearer and `{"player_id":"<other human seat UUID>","category":"HARASSMENT","channel":"TEXT"}` | 201 with `{"received":true}`. One report per reporter and target in the room. The channel defaults to `VOICE`. A text report may target a human who posted in the room and then left. Other categories are `HATE`, `THREATS` and `OTHER`. |

The find and private create routes share a 30-per-minute window per client
address per API process. A blocked request returns 429. Public seats cannot be
created by private code joining, and manual host start applies only to private rooms.

Connect to `wss://<api-host>/api/sessions/{code}/voice` (local development uses
`ws`). Send `{"type":"auth","token":"<seat token>"}` as the first message within
five seconds. The browser origin must match an entry in
`CODEMAFIA_CORS_ORIGINS`. The server replies with `welcome` containing your player
ID, peers and their microphone status, ICE settings and the relay-only flag. The
chat endpoint advertises whether voice is enabled. Only active human members
of the room can connect, from the lobby through final results, when at least two humans are eligible. If the configured
TURN provider is unavailable, the server sends `relay_unavailable` and the game
continues.

Client frames are `offer` or `answer` with `to` and audio-only `sdp`, `ice`
with `to` and a browser ICE candidate object, `mute` with boolean `muted`, and
`ping`. Relayed SDP and ICE include server-assigned `from`. Presence and
microphone frames are `joined`, `left`, `unavailable` and `mute`. The server
answers pings with `pong` and sends `ended` when signaling eligibility
expires. Close code 1008 means refused or ended, 4001 means another tab took over the
seat, and 1011 is a temporary failure the browser may retry.
Frames are limited to 12 KiB and 80 per 10 seconds per connection. Audio flows
through WebRTC. Gameplay still uses the REST API.
