# CodeMafia: Escape the System

Social deduction, collaborative coding challenges, and escape-room puzzles for four players.

Three players work together to escape while a hidden Mafia player tries to delay them. The crew solves programming and logic puzzles against a shared clock and uses discussion, role abilities, and voting to identify the saboteur. Players reason about code as a group; the server checks answers without executing submitted code.

**[Play CodeMafia](https://codemafia-web.onrender.com)** · [API health](https://codemafia-api.onrender.com/health) · [GitHub Actions](https://github.com/jgb23002/CodeMafia/actions)

![CodeMafia home page with name, avatar, public match and private room options](docs/screenshots/home.png)

## Course and team

**University of Connecticut · CSE 4095 — Special Topics: Agentic Programming · Team 10**

| Member | GitHub | Primary areas |
| --- | --- | --- |
| Jiya Gorasiya | [@jgb23002](https://github.com/jgb23002) | Architecture, API contracts, sessions and roles, round engine and final integration |
| Priyanshi Sitlani | [@pr1yanshii](https://github.com/pr1yanshii) | React foundation, lobby UI, phase and voting UX, frontend tests |
| Gabriella Luciani | [@gel22008](https://github.com/gel22008) | PostgreSQL schema, challenge seeds and engine, challenge screen, browser QA |
| Michael Garcia | [@MEG22019](https://github.com/MEG22019) | FastAPI foundation, CI, winner evaluation, results and sabotage validation |

The [contribution and AI-use record](docs/CONTRIBUTIONS_AND_AI_USE.md) links each member's commits, pull requests, and issues.

## Key features

- **Matchmaking.** Public matchmaking with optional bot filling, and private rooms joined by code.
- **Onboarding.** An interactive How to Play tutorial with offline practice for every role, player avatars, and remembered names and preferences.
- **Gameplay.** Secret roles, five server-timed rounds, paired coding and escape challenges, Mafia sabotage, three support abilities, solve notifications, discussion skips, and voting or abstention.
- **Communication.** Room-scoped text chat and optional WebRTC voice from the lobby to final results, with mute, block, and report controls.
- **Results.** Reconnect to a saved seat, final role reveal and scores, and same-browser match history.
- **Responsive UI.** Desktop and mobile layouts tested from 320 to 2560 px wide.

## How to play

1. **Join.** Choose a name and avatar, then find a public match or create or join a private room.
2. **Reveal.** Each player privately sees one role: Mafia, Detective, Hacker, or Civilian.
3. **Play up to five rounds.** Each round runs **Sabotage → Challenge → Discussion → Voting → Round Results** (default 15 / 120 / 60 / 30 / 10 seconds).
   - **Challenge.** One coding challenge and one escape puzzle per round. Each active player gets three attempts per challenge, and each wrong answer removes 15 seconds from the shared clock. Solving both ends the phase early.
   - **Discussion.** The group moves on when every active human chooses **Skip Discussion** or the timer ends.
   - **Voting.** Vote for another active player or choose **Skip Vote**. Rounds 1–2 record suspicion only. From Round 3, a strict majority of all active players eliminates someone; ties or too few votes eliminate nobody.
4. **Win.** The escape team wins by solving **eight unique challenges** or eliminating the Mafia. The Mafia wins if at most one other player remains active or Round 5 ends without an escape-team win. Final results reveal every role.

### Roles and abilities

| Role | Team and objective | Ability | Limit and timing |
| --- | --- | --- | --- |
| Mafia | Saboteur · prevent the escape and stay hidden | Cut up to 30 seconds from the upcoming challenge clock, or hide its escape clue for 30 seconds | Sabotage phase, once per round, three times per match |
| Detective | Escape team · identify the Mafia | Privately learn whether another active player is the Mafia | Once per match, during Discussion from Round 3 |
| Hacker | Escape team · reverse sabotage | Reveal a hidden clue, or restore the seconds removed by that round's time sabotage | One use per match, during an active Challenge |
| Civilian | Escape team · keep the crew solving | Add 15 seconds to the shared clock | Once per match, during an active Challenge |

The [role abilities guide](docs/ROLE_ABILITIES.md) and [specification](SPECIFICATION.md) give the complete rules.

![Desktop gameplay during a Challenge phase showing the Hacker's private abilities, the hidden-clue sabotage notice, the challenge cards and the open text chat](docs/screenshots/gameplay-abilities-chat.png)

### Scoring

Each player on the winning side earns **100 points**. The first correct solver of each unique challenge earns **10 points**, regardless of role. Results are saved in PostgreSQL and can be reopened from Match History.

### Public and private matches

- **Private rooms** use a shareable room code. The host starts once four human players have joined.
- **Public matchmaking** places players in the oldest open room. Every human confirms readiness, then a five-second countdown starts the match. When bot filling is enabled, labeled bots fill empty seats after a short delay and follow the same server rules as humans.

No one can join a match that has already started. A player who reloads or closes a tab can return to their original seat through **Reconnect to a game**.

| Private lobby | Final results |
| --- | --- |
| ![Private room lobby with room code and four joined players](docs/screenshots/private-lobby.png) | ![Final results revealing every role and score after the team escaped](docs/screenshots/final-results.png) |

Screenshots were captured from a local game using the public development challenges and test player names.

### Text and voice communication

Both room types share one text chat from the lobby to final results. Active players can post short plain-text messages with rate limiting, and eliminated players can read. Optional voice uses peer-to-peer WebRTC audio with server-relayed signaling. Microphones start muted, and players can mute individuals, deafen, block, and report. Voice for public rooms is turned off by default and requires a TURN relay when enabled in production. CodeMafia does not record audio.

## Architecture and technology

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, React Router, Vite |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Database | PostgreSQL 16 through psycopg 3, with versioned SQL migrations |
| Real-time | HTTP polling for game state and chat, WebSocket signaling, WebRTC audio |
| Testing and CI | Pytest, Vitest, Testing Library, Playwright, Ruff, GitHub Actions |
| Hosting | Render (static site and web service), Neon PostgreSQL |

The server owns identity, roles, phases, deadlines, answers, votes, and winners. The React client renders only the state that the authenticated seat is allowed to see.

```mermaid
flowchart LR
    subgraph Render
        Site["Static site · React and TypeScript"]
        API["FastAPI · seat authorization, game engine, chat and signaling"]
    end
    Player["Player browser"] -->|HTTPS loads app| Site
    Player -->|HTTPS · actions and polling| API
    Player <-->|WSS · voice signaling| API
    API <-->|SQL| DB[("Neon PostgreSQL")]
    Player <-->|WebRTC audio · direct or TURN relay| Peer["Other player browser"]
```

See the [architecture guide](docs/ARCHITECTURE.md) for the source map and engine model.

### Repository structure

```text
CodeMafia/
├── .github/           # CI workflows and issue and PR templates
├── backend/
│   ├── app/           # API, game engine, and database administration
│   ├── data/          # Public development challenges
│   ├── migrations/    # Versioned PostgreSQL schema (001–011)
│   └── tests/         # Unit and PostgreSQL integration tests
├── frontend/
│   ├── src/           # React views, styles, API client, and unit tests
│   ├── e2e/           # Playwright browser scenarios
│   └── scripts/       # Build-time check for development answer markers
├── docs/              # Architecture, QA, deployment, and coursework evidence
├── API.md             # HTTP and signaling contract
├── DATABASE.md        # Schema, migrations, and seeds
└── SPECIFICATION.md   # Implemented game rules
```

## Run locally

Install **Python 3.11 or later**, **Node.js 22 or later** with npm, and **PostgreSQL 16** with its client tools. Start a local PostgreSQL server with a login that can create databases. The examples use PostgreSQL's default login for your OS user; if yours differs, adapt `createdb` and the URL in your ignored `.env`. For PowerShell, see [Windows setup](docs/QA_CHECKLIST.md#windows-setup).

**Backend and development database** (macOS or Linux, from the repository root):

```sh
git clone https://github.com/jgb23002/CodeMafia.git
cd CodeMafia
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
cp .env.example .env
createdb -h 127.0.0.1 codemafia
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m backend.app.db check
.venv/bin/python -m uvicorn backend.app.main:create_app --factory --host 127.0.0.1 --port 8000
```

`migrate up` applies all eleven migrations, and `seed` loads the ten public development challenges. [Local API health](http://127.0.0.1:8000/health) should return HTTP 200 with schema version **11**. The [database guide](DATABASE.md) covers rollback, reseeding, and the alternate development deck.

**Frontend**, in a second terminal from the repository root:

```sh
cd frontend
npm ci
cp .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open the [local frontend](http://127.0.0.1:5173). Use four separate browser profiles for a private room. For a solo public match, set `CODEMAFIA_PUBLIC_BOTS_ENABLED=true` in the root `.env` and restart the API. If a port is in use, choose another, match `VITE_API_URL` to the API port, and add the frontend origin to `CODEMAFIA_CORS_ORIGINS`.

### Environment variables

Start from the [backend example](.env.example) and [frontend example](frontend/.env.example). Both `.env` files are ignored by Git.

| Variable | Required | Purpose and safe example |
| --- | --- | --- |
| `CODEMAFIA_DATABASE_URL` | API startup and database commands | PostgreSQL connection, for example `postgresql://127.0.0.1:5432/codemafia` |
| `CODEMAFIA_TEST_DATABASE_URL` | Backend PostgreSQL tests | Disposable database whose name ends in `_test` |
| `CODEMAFIA_ENV` | Production | `development` by default; `production` enables release safeguards |
| `CODEMAFIA_CORS_ORIGINS` | Hosted frontend | Comma-separated allowed origins, for example `http://127.0.0.1:5173` |
| `CODEMAFIA_RELEASE_CHALLENGES_FILE` | Production API | Path to the private challenge JSON; leave unset locally |
| `CODEMAFIA_PUBLIC_MATCHMAKING_ENABLED`, `CODEMAFIA_PUBLIC_BOTS_ENABLED` | Optional | Turn public matchmaking and bot filling on or off |
| `CODEMAFIA_PHASE_SECONDS` | Optional | Five phase lengths for demos and tests, for example `8,60,20,20,6` |
| `VITE_API_URL` | Frontend builds | API origin, for example `http://127.0.0.1:8000` |
| `VITE_USE_MOCK_API`, `VITE_MOCK_BOTS` | Optional | `true` runs the browser-only demo; use `false` with the real API |

Voice and TURN variables are documented in the [deployment guide](docs/DEPLOYMENT.md#online-matchmaking-and-voice).

## Testing

Use a dedicated, disposable test database. The test suite refuses database names that do not end in `_test`. Run the suites one at a time if they share a database.

```sh
createdb -h 127.0.0.1 codemafia_test
export CODEMAFIA_TEST_DATABASE_URL=postgresql://127.0.0.1:5432/codemafia_test
.venv/bin/python -m pytest backend/tests -q
.venv/bin/python -m ruff check backend
.venv/bin/python -m ruff format --check backend
cd frontend
npm test
npm run typecheck
npm run build
```

The backend suite includes real-PostgreSQL tests for migrations, concurrency, voting, sabotage, role abilities, privacy, and every win reason. The production build also checks that no development answer markers reach the bundle. The [QA checklist](docs/QA_CHECKLIST.md#a-automated-pass-playwright-real-backend--postgresql) covers the Playwright suites for four-browser games, media, bots, role abilities, communication, and responsive layout. GitHub Actions runs the backend, frontend, and integration checks on every pull request.

## Deployment

Production runs on Render: a static site for the frontend and a web service for the API, backed by Neon PostgreSQL at schema version 11. The [deployment guide](docs/DEPLOYMENT.md) is the authoritative source for build settings, environment configuration, protected challenge content, the guarded schema upgrade procedure, and hosted smoke tests.

## Peer evaluation

On December 3, 2026, the team reported **34 evaluations** with a **4.86 / 5 overall average** and a **5 / 5 median**.

| Ease of use | Functionality | Design and appearance | Usefulness | Features and completeness | Overall impression |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4.91 | 4.94 | 4.85 | 4.74 | 4.88 | 4.85 |

In response, the team added guided practice, avatars and saved preferences, clearer chat and voice controls, chapter-style challenge objectives, and more responsive gameplay. The [peer feedback record](docs/PEER_FEEDBACK_IMPLEMENTATION.md) lists all 34 entries, the changes made, and deferred requests.

## Security and privacy

- Each bearer credential identifies one room seat and is sent only in the `Authorization` header (or the first voice-signaling frame), never in a URL.
- The server assigns roles, checks answers, counts votes, and declares winners. Private roles and production answers never leave the server.
- Production challenge content is supplied through a private file outside Git. The repository contains only public development puzzles.
- All SQL is parameterized. The API limits request size, allows only configured origins, and returns safe error envelopes.
- Player names and chat render as plain text. CodeMafia does not record voice, and there are no user accounts.

## Known limitations

- Each match supports exactly four seats, and private rooms need four human players.
- Saved seats and match history live in one browser; there are no accounts or cross-device recovery.
- The API runs as a single instance, and clients poll for state instead of using push updates.
- Direct WebRTC connections can expose network addresses to peers. Relay-only TURN reduces this, and strict server-side media revocation would require a media server.
- Voice depends on microphone permission, a compatible browser, and network conditions. Physical-device and cross-network checks are tracked in the [QA guide](docs/QA_CHECKLIST.md#public-matchmaking-and-voice).
- Ingress rate limits, token expiry, and data retention remain deployment decisions, as recorded in the [decision record](docs/DECISIONS.md).

## Supporting documentation

| Topic | Document |
| --- | --- |
| Game rules | [Specification](SPECIFICATION.md) · [Role abilities](docs/ROLE_ABILITIES.md) · [Decisions and sign-off](docs/DECISIONS.md) |
| Implementation | [Architecture](docs/ARCHITECTURE.md) · [API contract](API.md) · [Database](DATABASE.md) · [Frontend](frontend/README.md) |
| Operations | [Deployment](docs/DEPLOYMENT.md) · [QA checklist](docs/QA_CHECKLIST.md) |
| Evidence | [MVP verification](docs/MVP_VERIFICATION.md) · [Peer feedback](docs/PEER_FEEDBACK_IMPLEMENTATION.md) · [Demo plan](docs/DEMO_PLAN.md) |
| Team process | [Contributing](CONTRIBUTING.md) · [Contributions and AI use](docs/CONTRIBUTIONS_AND_AI_USE.md) |

## Acknowledgments and AI-assisted development

CodeMafia was built by Team 10 for CSE 4095 at the University of Connecticut. We thank our classmates who playtested the game and submitted peer evaluations.

AI coding assistants were used throughout development, including Claude Code and OpenAI Codex, for code and test generation, debugging, documentation, and pull request drafting. Team members directed the scope of every AI-assisted change and were responsible for reviewing, testing, and merging it. The [contributions and AI-use record](docs/CONTRIBUTIONS_AND_AI_USE.md) lists each use by feature, tool, and responsible team member.
