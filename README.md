# CodeMafia: Escape the System

CodeMafia is a four-player social deduction game built with React, TypeScript, FastAPI and PostgreSQL for CSE 4095 — Agentic Programming.

Create a private room and invite three players with its code, or find a public match. When public bots are enabled, they fill empty seats and ready themselves while human players confirm readiness. Each player privately receives a role. Both room types offer text chat and optional browser voice from the lobby through final results for active players. In up to five rounds, players solve coding and escape puzzles, contend with Mafia sabotage, and vote. The team wins by solving eight challenges or voting out the Mafia. The Mafia wins when only one other player remains active or the team runs out of rounds.

The server controls the timeline, validates actions and persists results. Reloading keeps your seat. **Reconnect to a game** and **Match history** use the seats saved in the same browser. The results show final roles and scores. Public matchmaking, text chat and voice extend the original coursework scope.

Open **How to Play** for a rules walkthrough and an optional offline practice round. The browser remembers your last-used display name, avatar and tutorial progress separately from your saved seats.

Each role has a private ability panel. Mafia sabotages, Detective checks one suspect, Hacker reverses one sabotage, and Civilian adds time. See the [role abilities guide](docs/ROLE_ABILITIES.md).

## Run locally

Use Python 3.11+, Node.js 22+ and PostgreSQL 16. Run these commands from the repository root on macOS or Linux. See the [QA guide](docs/QA_CHECKLIST.md#windows-setup) for PowerShell setup.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
cp .env.example .env
createdb codemafia
# Match CODEMAFIA_DATABASE_URL in .env to your local PostgreSQL connection.
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m uvicorn backend.app.main:create_app --factory --reload
```

The API listens at `http://localhost:8000`. Open `/health` to verify PostgreSQL and schema version 10, or `/docs` for OpenAPI.

In a second terminal, from the repository root:

```sh
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Open `http://localhost:5173` in four browser profiles. Use the [demo guide](docs/DEMO_PLAN.md) for rehearsal timing and an offline fallback.

## Checks

From the repository root, use a disposable PostgreSQL database whose name ends in `_test`. Omit the creation command if it already exists.

```sh
createdb codemafia_test
export CODEMAFIA_TEST_DATABASE_URL=postgresql://localhost:5432/codemafia_test
.venv/bin/python -m pytest backend/tests -q
.venv/bin/python -m ruff check backend
.venv/bin/python -m ruff format --check backend
cd frontend
npm test
npm run build
```

See the [QA guide](docs/QA_CHECKLIST.md) for four-player browser and WebRTC checks and [verification results](docs/MVP_VERIFICATION.md) for recorded evidence. The production build checks that development answer markers are absent.

## Project guides

- [Game specification](SPECIFICATION.md) and [team decisions](docs/DECISIONS.md)
- [Architecture](docs/ARCHITECTURE.md), [API contract](API.md), and [database guide](DATABASE.md)
- [Frontend development](frontend/README.md) and [deployment](docs/DEPLOYMENT.md)
- [Peer feedback implementation and verification](docs/PEER_FEEDBACK_IMPLEMENTATION.md)
- [Contributing](CONTRIBUTING.md) and [team contributions and AI use](docs/CONTRIBUTIONS_AND_AI_USE.md)

**Team:** Jiya Gorasiya, Priyanshi Sitlani, Gabriella Luciani, and Michael Garcia.
