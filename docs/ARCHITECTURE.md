# Architecture and integration boundaries

```mermaid
flowchart LR
    Browser[React + TypeScript] -->|JSON + Bearer token| API[FastAPI app factory]
    API --> Sessions[Session router + service]
    API --> Game[Round engine: /game, /votes, /sabotage]
    API --> Challenges[Challenges + answers]
    API --> ResultsAPI[Results]
    Sessions --> Adapter[PostgreSQL adapters]
    Game --> Adapter
    Challenges --> Adapter
    ResultsAPI --> Adapter
    Adapter --> DB[(PostgreSQL 16)]
    Seeds[Versioned challenge seeds] --> DB
    Results[Internal MatchRepository] --> DB
```

The server owns identity, roles, phase, round, deadlines, votes, sabotage and win decisions. React
renders authorized state. PostgreSQL persists identities, assignments, challenge
content and match records across processes. Render serves the frontend and API
separately, and production uses Neon PostgreSQL. See the
[deployment guide](DEPLOYMENT.md) for service boundaries and readiness checks.

## Source map

| Location | Purpose |
|---|---|
| frontend/src | React routes, live and mock API adapters, UI components and unit tests |
| frontend/e2e | Four independent browser contexts against the real API |
| backend/app/main.py | App factory, readiness/lifespan, shared middleware, session mounting |
| backend/app/config.py | Explicit environment settings, no credentials in representations |
| backend/app/sessions | Validated DTOs, session rules, persistence protocol and PostgreSQL adapter |
| backend/app/db | Checksummed migrations and deterministic immutable seed commands |
| backend/migrations | Forward and reverse PostgreSQL schema |
| backend/data | Public development challenges. Release definitions are supplied privately to the backend. |
| backend/app/game | Round engine (lazy deadline catch-up under the room lock), synchronized snapshot, votes, sabotage |
| backend/app/challenges | Round challenge board, answer checking, shared challenge timer |
| backend/app/matches.py, results.py, sabotage.py | Win evaluation, result storage/API, sabotage validation |
| backend/tests | Unit, real PostgreSQL, concurrency, persistence and application tests |
| .github/workflows | Backend, frontend and four-player integration CI |

## Session integration

The [app factory](../backend/app/main.py) mounts the session router, which owns
the full `/api/sessions` prefix. The shared `SessionService` uses
`PostgresRepository`. The [HTTP client](../frontend/src/api/httpApi.ts) maps
the API’s snake_case fields to frontend types.

Private registration POSTs create a new identity. The client reuses the original
credential on reconnect and avoids replaying a registration after an uncertain
commit. Caller-private `/state` stays private even at GAME_OVER. The
[API contract](../API.md) defines endpoints and authorization.

## Transactions, lifecycle and security

Each operation opens its own PostgreSQL transaction. The repository interface
supports isolated fakes for tests. Real tests exercise distinct connections
and independent Python processes. See the [database guide](../DATABASE.md) for
locks, foreign keys, commit and retry behavior.

App startup verifies a live SQL connection, schema version 11, and the
required challenge content. Migrations
are explicit administrative commands. Health failures and unexpected errors use
safe envelopes; the API bounds body buffering and allows only configured origins.
Credentials are held per seat. Room codes identify rooms. The backend loads
production answer keys from a private file and excludes them from responses and
OpenAPI. The live role screen keeps role data out of browser storage.

## Round engine and synchronization

`GameService` has no background worker. Every `/game` read, vote or sabotage locks
the session row FOR UPDATE and applies every transition whose persisted deadline has
passed. Each new phase starts at the previous deadline, so all browsers share one
timeline, however irregularly they poll. Each change increments `sessions.state_version`.
Clients render only snapshots with a non-decreasing version and send their visible
round with every action, so the server rejects stale actions (409 STALE_STATE).
Presence is a throttled `last_seen_at` heartbeat written on `/game` polls. The frontend
polls `/game` every second in `useGame` and renders `GamePage` by phase. The snapshot
also carries validated solves for notifications. The shared room layout retains its
communication panel across the lobby, role reveal, gameplay, and results routes.
`useChat` polls for messages after its last cursor and receives a roster without
roles and the caller's permissions. A message writer takes the room’s exclusive
lock, so committed message IDs are visible in order. The chat response provides
none of the private gameplay snapshot.

## Public allocation and voice signaling

Both entry modes persist sessions and seats in PostgreSQL and call the same
game initializer. Public waiting-room polling renews a seat's lease and advances
the ready countdown. The queue, countdown and credentials survive an API restart.

When a player joins voice, the browser opens a separate authenticated WebSocket that
lasts across room screens. FastAPI checks persisted room membership and active status before forwarding
any signaling. The room registry is local to one API process. Four peers
use a full WebRTC audio mesh with up to three peer connections per browser and
six links per room. The lower player UUID initiates each link to avoid competing
offers. On restarts, browsers reconnect via signaling and rebuild the mesh.
Closing voice stops microphone tracks and releases peer connections.
[Hosting and TURN configuration](DEPLOYMENT.md#online-matchmaking-and-voice)
