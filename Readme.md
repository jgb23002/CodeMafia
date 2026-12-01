# CodeMafia: Escape the System

CSE 4095 — Agentic Programming. A four-player social-deduction game combining
Mafia, coding challenges, and escape-room puzzles.

**Status: MVP complete on `jiya`, awaiting team sign-off and PR review.**
React/TypeScript + FastAPI + PostgreSQL run a full four-player game:
- **Lobby:** create, join with a code, start.
- **Secret roles.**
- **A server-owned five-round loop:** sabotage → coding/escape challenges → discussion →
  voting/elimination → round results.
- **Wins and final results:** win detection and a final results screen that reveals roles.
- **Reliability:** every browser follows one server timeline. Reloading or reopening a
  closed tab resumes the same seat, and outdated tabs cannot override newer state.

The rules are in [SPECIFICATION.md](SPECIFICATION.md). Rule approval by all four members
and PR review are human acceptance gates ([DECISIONS.md](docs/DECISIONS.md)).

## How to play

1. One player creates a room and shares the six-character code; three others join.
2. The host starts; each player privately reveals their role (one Mafia, three others).
3. Each round: the **Mafia** may sabotage (cut 30 s or hide the escape clue). Then
   everyone solves the round's **coding and escape challenges** together, **discusses** on
   your own call, and **votes**. From round 3, a majority vote eliminates a player.
4. The team wins by solving 8 of 10 challenges or voting out the Mafia. The Mafia wins
   if only one other player is left, or after round 5.

## Local setup

Requires Python 3.11+, Node 22+ and a running PostgreSQL 16 server. Commands below
run from the repository root on macOS/Linux. PostgreSQL's `createdb` must connect
to a role allowed to create databases; set connection environment variables if
your server needs a host, port, user, or password. Never commit real credentials.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
cp .env.example .env
createdb codemafia
createdb codemafia_test
# Edit .env to match your own PostgreSQL connection.
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m backend.app.db check
.venv/bin/python -m uvicorn backend.app.main:create_app --factory --env-file .env --reload
```

Backend: http://localhost:8000; health: http://localhost:8000/health;
OpenAPI: http://localhost:8000/docs. Startup fails safely if PostgreSQL or the
migration is missing. Migrations run explicitly, never inside request handling.

In a second terminal:

```sh
cd frontend
npm ci
cp .env.example .env
# The example defaults to the real API at http://localhost:8000.
npm run dev
```

Open http://localhost:5173 in four tabs or browser profiles (each tab is one player),
create a room, join three players, start as host, reveal roles and press **Continue to
game**. Refreshing keeps your seat. If a tab closes, open the site again and use
**Reconnect to a game → Rejoin as …** on the home page.

For a quicker game (demos/testing), shorten the server phase windows, given as sabotage,
challenge, discussion, voting and results seconds:

```sh
CODEMAFIA_PHASE_SECONDS=8,60,20,20,6 .venv/bin/python -m uvicorn backend.app.main:create_app --factory --env-file .env
```

`VITE_USE_MOCK_API=true` runs a standalone in-browser mock of the same game (no backend;
four tabs in one browser profile share it). Mock roles and credentials are client-visible
demo data; use the real API for role privacy. Rooms do not expire automatically.
Existing databases need `migrate up` after pulling (schema version 3).

## Verification

Unit tests can run without a database. PostgreSQL tests use a fresh schema per
test and refuse database names that do not end in `_test`. Export the test URL
explicitly; `.env` is not automatically loaded by the pytest fixtures.

```sh
export CODEMAFIA_TEST_DATABASE_URL=postgresql://localhost:5432/codemafia_test
.venv/bin/python -m pytest backend/tests -q
.venv/bin/python -m ruff check backend
.venv/bin/python -m ruff format --check backend
cd frontend
npm run coverage -- --maxWorkers=2 --minWorkers=1
npm run build
npx playwright install chromium
```

For the real four-player browser test, migrate/seed a disposable database first,
then run from `frontend/`:

```sh
export CODEMAFIA_DATABASE_URL=postgresql://localhost:5432/codemafia_test
export CODEMAFIA_PYTHON="$(pwd)/../.venv/bin/python"
npm run test:e2e
```

This starts its own backend/frontend on ports 18000/15173 (with short phase windows)
and runs two four-browser tests: lobby/roles, and a full synchronized first round with
reload, close-and-reconnect and stale-action checks. Do not point browser tests at
production: they create real test rooms. CI runs backend/PostgreSQL tests, frontend
unit/build checks and browser integration. Latest local results are in
[MVP_VERIFICATION.md](docs/MVP_VERIFICATION.md).

## Project guides

- [Rules and state machine](SPECIFICATION.md), [HTTP contracts](API.md)
- [Complete candidate decisions and team sign-off](docs/DECISIONS.md)
- [Database, challenges, migration and reset guide](DATABASE.md)
- [Architecture](docs/ARCHITECTURE.md), [session integration](docs/SESSION_INTEGRATION.md)
- [Deployment checklist and blockers](docs/DEPLOYMENT.md)
- [Phase 1 acceptance and verification](docs/PHASE1_STATUS.md)
- [Week 12 roles/UI/tests checklist](docs/WEEK12_STATUS.md)
- [MVP verification and integration fixes](docs/MVP_VERIFICATION.md)
- [Team contributions and AI-use summary](docs/CONTRIBUTIONS_AND_AI_USE.md)
- [Final demo plan](docs/DEMO_PLAN.md)
- [Contribution/review workflow](CONTRIBUTING.md), [weekly checklist](docs/INTEGRATION_CHECKLIST.md)

Team: Jiya Gorasiya, Priyanshi Sitlani, Gabriella Luciani, Michael Garcia.
Changes to `main` require a reviewed PR and successful required checks.
