# Architecture and integration boundaries

```mermaid
flowchart LR
    Browser[React + TypeScript] -->|JSON + Bearer token| API[FastAPI app factory]
    API --> Sessions[Sessions and public matchmaking]
    API --> Game[Round engine, votes and abilities]
    API --> Challenges[Challenges + answers]
    API --> ResultsAPI[Results]
    API --> Chat[Room chat]
    Browser <-->|Authenticated WebSocket| Voice[Voice signaling in FastAPI]
    Sessions --> Adapter[PostgreSQL adapters]
    Game --> Adapter
    Challenges --> Adapter
    ResultsAPI --> Adapter
    Chat --> Adapter
    Voice --> Adapter
    Adapter --> DB[(PostgreSQL 16)]
    Seeds[Versioned challenge seeds] --> DB
```

FastAPI authenticates seats and owns roles, phases, deadlines, votes, challenge
validation, abilities and match outcomes. React renders the state authorized for
each seat. Render hosts the frontend and API separately, with Neon PostgreSQL
for durable state. See the [deployment guide](DEPLOYMENT.md) for hosting and readiness.

## Source map

| Location | Purpose |
|---|---|
| frontend/src | React routes, live and mock API adapters, UI components and unit tests |
| frontend/e2e | Isolated browser contexts against the real API |
| backend/app/main.py, backend/app/config.py | App factory, readiness, middleware and environment settings |
| backend/app/sessions, backend/app/matchmaking.py | Seat admission, lobby, public allocation and reconnect |
| backend/app/db, backend/migrations, backend/data | Migration tooling, versioned schema and public development seeds |
| backend/app/game | Round engine, synchronized snapshot, votes, abilities and room chat |
| backend/app/challenges | Round challenge board, answer checking, shared challenge timer |
| backend/app/matches.py, backend/app/results.py, backend/app/voice.py | Win evaluation, saved results and voice signaling |

## API, identity and persistence

The [HTTP client](../frontend/src/api/httpApi.ts) maps JSON fields under
`/api/sessions` to frontend types. A room code identifies the room and a bearer
credential authenticates one seat. The server checks room membership, host
authority and action eligibility. Registration creates a seat. Reconnect reuses
its saved credential, and the client avoids replaying registration after an
uncertain commit. The caller-private `/state` remains private after GAME_OVER.
Other players’ roles appear through the results API after the match.
[API contract](../API.md)

PostgreSQL adapters open per-operation transactions. Room locks serialize writes,
and database constraints protect seat admission, votes and unique solves. Room
state, deadlines, chat and scores survive API restarts. The repository interfaces
support fakes, and integration tests use distinct connections and processes.
[Database guide](../DATABASE.md)

Startup verifies PostgreSQL, the expected schema and the required challenge
content. The API restricts origins, bounds request bodies and returns safe error
envelopes. The live role screen keeps roles out of browser storage. Private puzzle
keys stay server-side. The board sends allow-listed fields and can reveal the
correct answer and explanation for a solved or closed card while its phase is open.
[Challenge API](../API.md#challenge-formats-and-the-proposed-shared-tries-rule-gabriella-dec-2026)

## Round engine and synchronization

`GameService` advances the game on requests such as `/game` polls, votes and
sabotage. Under a `FOR UPDATE` room lock, it processes elapsed transitions from
their persisted deadlines, so delayed polls catch up on the same timeline. Early
transitions use server-validated actions, such as a completed challenge pair or
discussion consensus. Shared gameplay updates increment `sessions.state_version`.
The frontend polls `/game` every second, renders only snapshots at least as recent
as the last accepted version, and sends its visible round with gameplay actions
so stale requests can receive `409 STALE_STATE`. A throttled heartbeat records
presence without pausing play when a seat disconnects.

## Matchmaking, chat and voice

Private rooms and public matches share the same game initializer. Public
waiting-room polls renew the seat lease and advance the ready countdown. Public
rooms can fill open seats with server-controlled bots. Queue state, countdowns and
credentials persist in PostgreSQL.

The room layout keeps communication available across the lobby, role reveal,
gameplay and results. Chat polls for messages after the last cursor and returns
the caller’s permissions and a role-free roster. Chat writes take the exclusive
room lock so committed message IDs are visible in order.

Voice uses an authenticated WebSocket for signaling. FastAPI checks persisted
room membership and active status before forwarding signals. Audio uses a WebRTC
mesh with up to three peer connections per browser. The lower player UUID initiates
each connection to avoid competing offers. The signaling registry lives in one
API process. After a restart, browsers reconnect and rebuild the mesh. Leaving
voice closes peers and stops microphone tracks.
[Hosting and TURN configuration](DEPLOYMENT.md#online-matchmaking-and-voice)
