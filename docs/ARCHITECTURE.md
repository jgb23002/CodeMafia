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
content and match records across processes. No production in-memory fallback.

## Source map

| Location | Purpose |
|---|---|
| frontend/src | Priyanshi's React routes, live/mock API adapters, lobby and unit tests |
| frontend/e2e | Four independent Chromium players against the real API |
| backend/app/main.py | App factory, readiness/lifespan, shared middleware, session mounting |
| backend/app/config.py | Explicit environment settings, no credentials in representations |
| backend/app/sessions | Validated DTOs, session rules, persistence protocol and PostgreSQL adapter |
| backend/app/db | Checksummed migrations and deterministic immutable seed commands |
| backend/migrations | Forward and reverse PostgreSQL schema |
| backend/data | Ten server-only challenge definitions/answer keys |
| backend/app/game | Round engine (lazy deadline catch-up under the room lock), synchronized snapshot, votes, sabotage |
| backend/app/challenges | Round challenge board, answer checking, shared challenge timer |
| backend/app/matches.py, results.py, sabotage.py | Win evaluation, result storage/API, sabotage validation |
| backend/tests | Unit, real PostgreSQL, concurrency, persistence and application tests |
| .github/workflows | Backend, frontend and four-player integration CI |

The original frontend and CI commits were merged into `jiya`, preserving authors.
The user's 2026-11-17 request consolidates remaining Phase 1 implementation there;
this does not transfer ownership of later gameplay tasks or alter other branches.

## Transactions, lifecycle and security

Each operation opens a new psycopg connection at READ COMMITTED. Join/start use
FOR UPDATE on the session row; lobby reads use FOR SHARE. Adapter operations
commit before success, roll back failures and release connections/locks. The
repository interface remains usable by isolated fake tests. Real tests exercise
distinct connections and independent Python processes.

App startup verifies a live SQL connection and migration version. Migrations
are explicit administrative commands. Health failures and unexpected errors use
safe envelopes; the API bounds body buffering and allows only configured origins.
The browser holds a private bearer token per tab. Room codes never authenticate.
Answer keys stay under backend/data and out of safe queries, DTOs and OpenAPI.

Week 12 adds caller-private role retrieval through /state and a live reveal/hide
screen. Real role data is never stored in shared browser storage.

## Round engine and synchronization (Week 13)

`GameService` has no background worker. Every `/game` read, vote or sabotage locks
the session row FOR UPDATE and applies every transition whose persisted deadline has
passed. Each new phase starts at the previous deadline, so all browsers share one
timeline, however irregularly they poll. Each change increments `sessions.state_version`.
Clients render only snapshots with a non-decreasing version and send their visible
round with every action, so the server rejects stale actions (409 STALE_STATE).
Presence is a throttled `last_seen_at` heartbeat written on `/game` polls. The frontend
polls `/game` every second in `useGame` and renders `GamePage` by phase.
