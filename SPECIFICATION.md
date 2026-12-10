# CodeMafia: Escape the System - MVP specification

CSE 4095 — Agentic Programming. Team: Jiya Gorasiya, Priyanshi Sitlani,
Gabriella Luciani and Michael Garcia.

The rules below describe the original MVP and the online multiplayer extensions. The
[team agreement record](docs/DECISIONS.md#required-agreement-record) documents
the project tracker’s agreement goal and the evidence of shared rules.

## Scope and implementation status

Four browser clients play a social-deduction game with coding and escape
puzzles. The MVP is implemented end to end with React/TypeScript, FastAPI and
PostgreSQL. It covers create/join/lobby/start, secret roles, a server-owned five-round
engine (sabotage → challenges → discussion → voting → round results), ten seeded
challenges, voting and elimination, Mafia sabotage, win resolution, final results,
reconnect/reload and cross-browser state synchronization. Optional AI puzzles,
hints, extra roles and automatic rematches are outside the game’s scope.
See the [API contract](API.md) and [verification evidence](docs/MVP_VERIFICATION.md).
Hosted deployment and verification are tracked in the [deployment guide](docs/DEPLOYMENT.md).

## Identity, lobby and start

The private room creator becomes host. Three others join with the generated room code. Capacity
is four identities, including the host. Only waiting rooms accept joins. Full,
unknown and started rooms reject registration. Names are labels, not credentials.
Generated codes omit `I`, `O`, `0` and `1`. Display names are trimmed,
1–40 Unicode characters, and exclude control and formatting characters.
Independent 256-bit bearer tokens authenticate players. PostgreSQL stores globally
unique SHA-256 digests.
A room code never grants access to private state or lets anyone act for another player.
An authenticated duplicate join returns ALREADY_JOINED. Anonymous matching names
remain separate identities.

The host starts only once, with exactly four active players. The server randomly
assigns exactly one MAFIA, DETECTIVE, HACKER and CIVILIAN. It atomically commits the
four assignments plus SABOTAGE/round 1. The host is independent of role and can be
Mafia. The three non-Mafia roles have distinct once-per-match abilities. Lobby and game responses
never contain other players' full role assignments, tokens or answers. Each member retrieves only
their own role (`/state`, `/game`). Every role is revealed to room members only at
GAME_OVER (`/results`).

## Online matchmaking extension

Private rooms retain code-based joining and host-only start. A guest can leave a
private waiting room and free their seat. If the private host leaves, the waiting
room closes.

Public matchmaking fills the oldest eligible waiting room. It uses four distinct
ready seats and requires current human connections. When enabled, labeled bots
fill empty seats at 3, 5 and 7 seconds by default and are ready immediately. An
eligible human can replace a bot before the countdown expires. Replacing a bot
resets human readiness. The server sets a five-second countdown once every human
has confirmed and starts the match during the first
eligible poll once it elapses. A departure or missed heartbeat cancels the
countdown. A waiting seat shows as disconnected after eight seconds without a
heartbeat and expires after 35 seconds. Reloading can resume the seat within
that window. If the first player leaves, the oldest remaining player takes the
internal host slot. An empty room is removed during matchmaking cleanup.

No one can join an active match as a replacement. **Leave game** asks for
confirmation, then stops voice, releases the microphone and returns to the home screen.
Reloading the page is never treated as leaving. The original seat can still reconnect, and **Play
again** returns players home to choose either mode.

Bots appear in the roster and saved match results. The server schedules their
actions using stored phase times and applies the same challenge, voting,
sabotage, role ability and scoring rules as for humans. Each bot uses its own
role and the active roster. A Detective bot can favour a confirmed Mafia suspect
only after spending its investigation and receiving that result.
Bot timing and selected actions are stable across API restarts. Private rooms
require four human players.

## Shared state machine and round rules

```text
WAITING (round 0) -- private host or public ready countdown, exactly four --> SABOTAGE (round 1)
SABOTAGE -> CHALLENGE -> DISCUSSION -> VOTING -> ROUND_RESULTS
ROUND_RESULTS -- no winner, round < 5 --> SABOTAGE (round + 1)
VOTING resolution with a winner, or round 5 resolved --> GAME_OVER
Eighth unique solve during CHALLENGE --> GAME_OVER
```

Only the server advances phases. There is no client-chosen phase, round, deadline,
role or winner. Default windows are **15 / 120 / 60 / 30 / 10 seconds**
(sabotage / challenge / discussion / voting / round results). They are persisted as
server deadlines and are configurable for demos and tests with
`CODEMAFIA_PHASE_SECONDS` (for example `5,60,20,20,5`).

**Engine model.** There is no background worker. Every authenticated game read or
action takes the room's exclusive row lock and applies each transition whose stored
deadline has passed. The next phase starts at the previous deadline, not at the time
someone polled, so one late poll catches up deterministically. CHALLENGE closes early when
both round challenges are solved; DISCUSSION closes early when every active human is
ready; VOTING closes early when every active player has voted or skipped. A NEXT_ROUND phase is never stored, and GAME_OVER is terminal.

**Challenges.** Each room plays one deck of ten challenges, one coding and one escape
challenge per round, fixed when the room is created. Public matches and rooms without a
choice use the standard deck (pairs CM01/02 … CM09/10, or the private release set in
production). A private-room host may choose Gabriella's Data Lab deck (DL01/02 …
DL09/10) when the server has it seeded. Every rule below applies to both decks. Answers are compared with
server-only keys after normalizing both sides: capitals ignored, extra spaces ignored,
numbers compared by value (12 = 12.0), comma lists item by item (agreed by the team
Dec 1, Week 14; see backend/app/challenges/matching.py). Submitted code is never
executed. By default, active players, including the Mafia, get three attempts per
challenge. A wrong answer removes 15 s from the shared challenge deadline, never earlier than now.
A challenge counts once per match. The eighth unique solve ends the match immediately.
After the server validates a first solve, every player in the room sees one notification
with the solver's name, the challenge ID and the 10 points earned. Reloading or
reconnecting never repeats it.
The server redacts prompts outside the active challenge window. The challenge
API documents optional answer formats and the proposed, disabled-by-default
shared-tries setting. [Challenge formats](API.md#challenge-formats-and-the-proposed-shared-tries-rule-gabriella-dec-2026)

**Sabotage.** Only the active Mafia may sabotage during SABOTAGE: one action per round,
three per match. Doing nothing is a pass. REDUCE_TIME removes 30 s from that round's
challenge window (never below 15 s). HIDE_CLUE masks the escape prompt for the first
30 s of that round's CHALLENGE. Effects never carry over. While SABOTAGE is open, nobody
else can tell whether the Mafia acted.

**Private role abilities.** The Detective has one investigation per match during
Discussion from Round 3. The result states whether the selected active member
is the Mafia and never casts a vote. The Hacker can restore either an active
hidden clue or only the seconds a time sabotage removed, once per match in
Challenge. A successful override still counts as a Mafia sabotage. The Civilian
can add 15 seconds to an active Challenge clock once per match, including in an
unsabotaged round. Completed or expired rounds cannot be extended. Room members
see neutral recovery and support announcements without a player ID. See the
[role abilities guide](docs/ROLE_ABILITIES.md).

**Discussion.** Each active human can press **Skip Discussion** and can change their mind.
Voting opens when all of them are ready or the timer ends, never because of one player.
Readiness is stored per round, so every discussion starts with nobody ready. Bots do not
hold up the humans.

**Text chat.** Public and private rooms share one chat from the lobby to final results,
including the private role reveal. Active players can post 1–300 plain-text characters
up to five times per ten seconds. Eliminated players can read. Updates normally appear
within one second, and only authenticated room members can read them. A player can
block another seat's text and incoming audio in this tab or submit a report for review.
Public bots post at most one neutral reminder in each of the first two Discussions.
System messages announce successful solves and neutral sabotage, recovery, and time
effects. The Detective’s investigation stays private.

**Voice chat.** Active humans can opt into audio-only WebRTC while they are in either
room, including during final results. One session carries across room screens.
Microphone capture requires permission and starts muted. A local microphone check
releases the microphone immediately. Players can mute individuals, deafen, block and
report. Connection failures retry and text chat remains available. Leaving the
room or voice closes the browser’s peer connections and releases capture.
Elimination revokes signaling and closes audio in the app. A room needs at
least two active humans for voice. Bots appear in text with a Bot label.
Direct connections can disclose network addresses to peers. Relay-only TURN
reduces this exposure. A modified peer can ignore browser-side media teardown.
Strict server-enforced media revocation would require a media server.
CodeMafia does not record voice. See [browser and hosting requirements](docs/DEPLOYMENT.md#online-matchmaking-and-voice).

**Voting.** One immutable vote per active player per round. Self-votes, votes for
eliminated or unknown players, and replacements are rejected. **Skip Vote** records an
abstention: a final ballot that is not a vote against anyone. Missing votes also abstain.
Abstentions never lower the majority, which is always based on all active players.
Rounds 1–2 record suspicion votes without elimination. Rounds 3–5 eliminate one player
only with floor(active/2)+1 votes (3 of 4, 2 of 3, 2 of 2). Ties or insufficient votes
eliminate nobody. Individual votes are never published, only counts. Eliminated players
stay in the room as spectators and cannot answer, vote or activate abilities.

## Wins and completed results

NON_MAFIA wins at eight unique solves (ESCAPED) or when the Mafia is voted out
(MAFIA_ELIMINATED). MAFIA wins when at most one non-Mafia player remains active
(MAFIA_PARITY), or when round 5 resolves without a NON_MAFIA win (ROUND_LIMIT).
NON_MAFIA conditions are evaluated first. Winner, reason, solved count, final round and
completion time and scores are stored in the same transaction that sets GAME_OVER.
Each winning-side player receives 100 points. The first correct solver of each
unique challenge receives 10 points, regardless of role. Scores do not affect win conditions.

**Match history.** The browser can reopen completed results for up to four saved
seats. Every request is checked against the corresponding room credential. **Play
again** clears the active seat and keeps the completed seat for history; **Forget**
removes its saved access. Player names and identities persist with their rooms.
Each room creates a separate identity, even when the same display name is used.
Clearing browser storage or losing a saved seat credential removes access from
that browser. History is available while the match is retained on the server.
Credentials are room-scoped. There is no account recovery, seat transfer,
or token rotation. Public waiting seats expire as described above. Active and completed seats retain their existing lifetime.

## Reconnect, synchronization and stale clients

- **One timeline for every browser.** All clients poll `GET /game` (1 s) and receive the
  same phase, round, deadline and `state_version`. Each client gets only its own role.
- **Reload** keeps the tab's seat (sessionStorage) and resumes the current phase without
  registering again.
- **Closed tab / crash.** The browser also remembers up to four recent seats
  (localStorage). The home page offers "Rejoin as …", which reuses the existing
  seat. **Leave game** clears the active tab's seat and retains it for reconnect.
  Leaving the waiting room instead cancels that seat.
- **Disconnects** never pause timers or remove seats. The roster shows players who have
  not polled for 10 s as "Reconnecting…". Their missing actions are passes/abstentions.
- **Outdated state cannot win.** Every action carries the round the client is showing.
  The server rejects a mismatch with 409 STALE_STATE, and phase/eligibility are always
  re-checked under the room lock. The client never replaces a snapshot with an older
  `state_version`, and it resyncs after any stale or phase error.

## Frontend, errors and security

The live React UI renders server state. The API assigns roles, checks answers,
counts votes, advances phases, and declares winners. HTTP credentials travel in
Authorization headers. Voice uses the authenticated first frame described in
the [signaling contract](API.md#online-matchmaking-and-voice). Names render as plain text. Mock mode
(`VITE_USE_MOCK_API=true`) mirrors the server engine for offline demos; its data is
client-visible and is not a security boundary.

Errors use one envelope, `{ "error": { "code", "message", "details" } }`. Validation
reports field locations/types without echoing input. Responses distinguish 401/403/404/
409/422, 413 body limits, 500 failures and 503 readiness. Private responses are
`no-store`. CORS origins are explicit, SQL is parameterized, and HTTPS is required outside
local development. The [deployment guide](docs/DEPLOYMENT.md) covers review of
public hosting, rate limits, token expiry, backups and TLS.

## Verification and remaining human gates

Automated evidence covers unit and real-PostgreSQL backend tests (engine timeline,
catch-up, concurrency, voting, sabotage, every win reason, privacy), frontend unit tests,
and the [Playwright suites](docs/QA_CHECKLIST.md#a-automated-pass-playwright-real-backend--postgresql).
See [release evidence](docs/MVP_VERIFICATION.md) for the original MVP and later changes.
The [deployment guide](docs/DEPLOYMENT.md) and [decision record](docs/DECISIONS.md#required-agreement-record)
track hosted checks and coursework sign-off.
