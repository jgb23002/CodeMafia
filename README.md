# CodeMafia: Escape the System

**Social deduction, collaborative coding challenges, and escape-room puzzles for four players.**

CodeMafia is a multiplayer educational game that combines the strategy of Mafia with programming challenges and escape-room puzzles. Three players work together to escape while a hidden Mafia player attempts to delay their progress.

Players solve programming and logic puzzles against a shared timer, use unique role abilities, communicate with teammates, and vote to identify the hidden saboteur.

The game encourages problem-solving, critical thinking, collaboration, and strategic decision-making. All challenge answers and gameplay actions are validated by the server without executing submitted code.

**[Play CodeMafia](https://codemafia-web.onrender.com)** · [API Health](https://codemafia-api.onrender.com/health) · [GitHub Actions](https://github.com/jgb23002/CodeMafia/actions)

![CodeMafia Home Page](docs/screenshots/home.png)

## Course and Team

**University of Connecticut**

**CSE 4095 — Special Topics: Agentic Programming**

**Team 10**

| Team Member | GitHub | Primary Contributions |
|---|---|---|
| Jiya Gorasiya | [@jgb23002](https://github.com/jgb23002) | System architecture, API contracts, player management, secret roles, round engine, matchmaking, bots, role abilities, communication features, deployment, peer-feedback implementation, and final integration |
| Priyanshi Sitlani | [@pr1yanshii](https://github.com/pr1yanshii) | React frontend foundation, lobby interface, phase tracking, voting interface, gameplay rules testing, and browser verification |
| Gabriella Luciani | [@gel22008](https://github.com/gel22008) | PostgreSQL schema, challenge seeds, challenge engine, answer validation, challenge interface, Data Lab challenge content, and cross-browser QA |
| Michael Garcia | [@MEG22019](https://github.com/MEG22019) | FastAPI foundation, backend continuous integration, winner evaluation, match results API, and sabotage validation |

Detailed individual contributions and AI-assisted development practices are documented in [Team Contributions and AI Use](docs/CONTRIBUTIONS_AND_AI_USE.md).

## Key Features

- **Private Multiplayer Rooms:** Create or join a private game using a shareable room code.
- **Public Matchmaking:** Automatically find available public rooms, with automated bots filling empty seats when enabled.
- **Secret Roles:** Play as the Mafia, Detective, Hacker, or Civilian, each with a unique objective and ability.
- **Interactive Coding Challenges:** Solve programming, numerical, logic, and escape-room puzzles.
- **Multiple Challenge Decks:** Private-room hosts can choose between Classic and Gabriella's Data Lab deck.
- **Strategic Gameplay:** Use sabotage, role abilities, discussion, voting, and collaborative problem-solving.
- **Interactive Tutorial:** Learn gameplay rules through five guided lessons and offline practice for every role.
- **Text and Voice Communication:** Communicate through room-wide text chat and optional WebRTC voice.
- **Player Customization:** Choose an avatar and retain player names and preferences between matches.
- **Persistent Scoring:** Earn points for winning and successfully solving challenges.
- **Saved Match History:** Reopen completed results using saved room credentials.
- **Reconnection:** Recover the original player seat after refreshing or temporarily leaving the game.
- **Responsive Interface:** Desktop and mobile browser layouts tested across widths from 320 to 2560 pixels.

## How to Play

### 1. Join a Game

Choose a display name and avatar, then select one of the following options:

- Find a public match.
- Create a private room.
- Join a private room using its room code.

Each match supports four players, including automated bots in public matchmaking when enabled.

### 2. Discover Your Role

At the beginning of the match, every player receives one private role:

- Mafia
- Detective
- Hacker
- Civilian

Players cannot view other players' unrevealed role assignments.

### 3. Complete the Rounds

Each match contains a maximum of five rounds.

Every round follows five gameplay phases:

**Sabotage → Challenge → Discussion → Voting → Round Results**

| Phase | Default Duration | Purpose |
|---|---:|---|
| Sabotage | 15 seconds | The Mafia can interfere with the upcoming challenges. |
| Challenge | 120 seconds | Players collaborate to solve two challenges. |
| Discussion | 60 seconds | Players communicate, share suspicions, and discuss strategy. |
| Voting | 30 seconds | Players vote for another active player or abstain. |
| Round Results | 10 seconds | Players review the outcome before the next round. |

Each round includes one coding challenge and one escape-room puzzle.

Under the default rules, each active player receives three attempts per challenge. An incorrect answer removes 15 seconds from the shared challenge timer.

Solving both challenges advances the game before the timer expires.

Discussion can end early when all eligible active human players select **Skip Discussion**.

Rounds one and two use suspicion-only voting. Starting in round three, a strict majority of active players is required to eliminate another player. Ties and insufficient votes result in no elimination.

### 4. Win the Game

| Winning Side | Winning Condition |
|---|---|
| Escape Team | Successfully complete eight unique challenges. |
| Escape Team | Eliminate the Mafia through majority voting. |
| Mafia | Reach parity, leaving the Mafia with at most one other active player. |
| Mafia | Complete round five without an Escape Team victory. |

All character roles, final scores, and match outcomes are revealed when the game ends.

## Roles and Abilities

Each role has a unique objective and ability that encourages strategic gameplay.

| Role | Team and Objective | Special Ability | Usage |
|---|---|---|---|
| Mafia | Prevent the escape while remaining unidentified. | Remove up to 30 seconds from the upcoming challenge or hide an escape clue for 30 seconds. | Sabotage phase; once per round, up to three times per match. |
| Detective | Identify the hidden Mafia. | Privately investigate whether another active player is the Mafia. | Discussion phase from round three; once per match. |
| Hacker | Help the team recover from sabotage. | Recover a hidden clue or restore time removed by Mafia sabotage. | Challenge phase; one use per match shared between both options. |
| Civilian | Help the team complete challenges. | Add 15 seconds to the shared challenge timer. | Challenge phase; once per match. |

Mafia time sabotage cannot reduce a challenge window below 15 seconds. If the configured duration is already 15 seconds or less, no time is removed.

All role abilities are validated by the backend and do not award additional points.

See the [Role Abilities Guide](docs/ROLE_ABILITIES.md) and [Game Specification](SPECIFICATION.md) for complete gameplay rules.

![CodeMafia Gameplay, Role Abilities, and Text Chat](docs/screenshots/gameplay-abilities-chat.png)

## Challenge Decks

CodeMafia supports two challenge decks, each containing ten challenges.

| Deck | Description | Availability |
|---|---|---|
| Classic | Original programming, logic, and escape-room challenges. | Public and private matches |
| Data Lab | Numerical and multiple-choice challenges involving data science, programming, and logic. Includes formatted code, hints, and explanations for eligible resolved challenges. | Private matches only |

The Data Lab challenge content was authored by Gabriella Luciani.

Private-room hosts can select their preferred challenge deck when creating a match.

Public matchmaking always uses Classic. Private production Classic challenge definitions are stored outside the public repository.

Data Lab answers are publicly available in the repository, which is why the deck is restricted to private rooms.

## Scoring and Match History

| Achievement | Points |
|---|---:|
| Winning the match | 100 points per winning-side player |
| First successful solve of a unique challenge | 10 points |

Only the first successful solver of each challenge receives its challenge points.

Scores, winning conditions, final roles, and match results are stored in PostgreSQL.

Players can reopen completed matches through Match History using their saved room credentials.

## Public and Private Multiplayer

### Private Rooms

Private rooms use a shareable room code. Four human players must join before the host can start the match.

The host can select either available challenge deck.

### Public Matchmaking

Public matchmaking places players into the oldest available public room.

When bot filling is enabled, clearly labeled automated bots fill available seats if there are not enough human players.

After all required human players confirm readiness, a five-second countdown begins before the match starts.

Bots follow the same server-side gameplay rules as human players.

New players cannot join an already-started match. Existing players can reconnect to their original seat using retained room credentials.

| Private Room Lobby | Final Match Results |
|---|---|
| ![Private Room Lobby](docs/screenshots/private-lobby.png) | ![Final Match Results](docs/screenshots/final-results.png) |

Screenshots were captured using a local game with public development challenges and test player names.

## Text and Voice Communication

CodeMafia supports room-wide text communication and optional voice communication throughout the multiplayer experience.

### Text Chat

- Available from the lobby through final results.
- Supports room-specific messages and unread-message indicators.
- Active players can send messages.
- Eliminated players can read messages but cannot post new messages.
- Includes rate limiting and moderation controls.

### Voice Chat

- Uses WebRTC for audio and WebSockets for signaling.
- Supports microphone selection, mute, deafen, individual mute, blocking, reporting, and reconnection.
- Microphones initially remain muted.
- Automated bots do not participate in voice communication.
- Public voice is disabled by default and requires TURN relay infrastructure when enabled in production.

CodeMafia does not record voice audio.

## Architecture and Technology

CodeMafia uses a full-stack architecture with a server-authoritative multiplayer game engine.

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, React Router 7, Vite |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Database | PostgreSQL 16, psycopg 3, versioned SQL migrations |
| Game Synchronization | HTTP polling and server-controlled state |
| Voice Communication | WebRTC and WebSocket signaling |
| Backend Testing | Pytest |
| Frontend Testing | Vitest and Testing Library |
| Browser Testing | Playwright |
| Code Quality | Ruff and TypeScript type checking |
| Continuous Integration | GitHub Actions |
| Frontend Hosting | Render Static Site |
| Backend Hosting | Render Web Service |
| Database Hosting | Neon PostgreSQL |
| AI-Assisted Development | ChatGPT, OpenAI Codex, Claude Code |

The backend controls player identity, secret roles, challenge answers, phase transitions, shared deadlines, voting, scoring, and winning conditions.

The frontend retrieves synchronized game state and displays information according to the authenticated player's permissions.

```mermaid
flowchart LR
    subgraph Render
        Site["React and TypeScript Frontend"]
        API["FastAPI Backend"]
    end

    Player["Player Browser"] -->|HTTPS| Site
    Player -->|API Requests and Polling| API
    Player <-->|WebSocket Signaling| API
    API <-->|SQL| DB[("Neon PostgreSQL")]
    Player <-->|WebRTC Audio| Peer["Other Player Browser"]
```

See the [Architecture Documentation](docs/ARCHITECTURE.md) for further implementation details.

## Repository Structure

```text id="2vc2z9"
CodeMafia/
├── .github/           # CI workflows and contribution templates
├── backend/
│   ├── app/           # API, game engine, and database administration
│   ├── data/          # Public development challenges and Data Lab
│   ├── migrations/    # PostgreSQL schema migrations 001–012
│   └── tests/         # Backend and database integration tests
├── frontend/
│   ├── src/           # React components, pages, hooks, and API client
│   ├── e2e/           # Playwright browser tests
│   └── scripts/       # Production build validation
├── docs/              # Architecture, testing, deployment, and project records
├── API.md             # API and signaling contract
├── DATABASE.md        # Database schema and migrations
├── SPECIFICATION.md   # Game rules and requirements
├── CONTRIBUTING.md    # Contribution guidelines
└── README.md          # Project overview and setup
```

## Run Locally

### Requirements

- Python 3.11 or newer
- Node.js 22 or newer
- npm
- PostgreSQL 16 with client tools
- Git

Ensure that PostgreSQL is running locally and that the configured database user has permission to create and access databases.

The following instructions use macOS or Linux terminal commands. On Windows, use the corresponding PowerShell commands and virtual environment paths.

### Backend Setup

Clone the repository and create a Python virtual environment.

```bash id="4b3pvz"
git clone https://github.com/jgb23002/CodeMafia.git
cd CodeMafia

python3 -m venv .venv

.venv/bin/python -m pip install -r backend/requirements-dev.txt

cp .env.example .env
```

Create the local development database.

```bash id="gj0mrr"
createdb -h 127.0.0.1 codemafia
```

Configure the root `.env` file to match your local PostgreSQL connection settings.

Apply database migrations and load the development challenges.

```bash id="qsm9ma"
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m backend.app.db seed-deck DATA_LAB
.venv/bin/python -m backend.app.db check
```

The Data Lab seeding command is optional for a Classic-only local installation.

Start the backend.

```bash id="2f4m2s"
.venv/bin/python -m uvicorn backend.app.main:create_app --factory --host 127.0.0.1 --port 8000
```

Verify backend availability at:

http://127.0.0.1:8000/health

Expected response:

```json id="jcbf8h"
{
  "status": "ok",
  "database": "ok",
  "schema_version": 12
}
```

### Frontend Setup

Open a second terminal from the repository root.

```bash id="hsxtms"
cd frontend

npm ci

cp .env.example .env

npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open the application at:

http://127.0.0.1:5173

Use four separate browser profiles to test a private multiplayer match.

To test a solo public match with automated bots, set the following variable in the root `.env` file and restart the backend:

```text id="sqr3n6"
CODEMAFIA_PUBLIC_BOTS_ENABLED=true
```

If different ports are required, update the frontend API URL and backend CORS configuration accordingly.

For additional information, see the [Frontend Documentation](frontend/README.md) and [Database Documentation](DATABASE.md).

## Environment Variables

Start with the provided configuration examples:

- [Backend Environment Example](.env.example)
- [Frontend Environment Example](frontend/.env.example)

Local `.env` files are excluded from Git.

| Variable | Purpose |
|---|---|
| `CODEMAFIA_DATABASE_URL` | PostgreSQL database connection URI |
| `CODEMAFIA_TEST_DATABASE_URL` | Disposable PostgreSQL test database connection |
| `CODEMAFIA_ENV` | Application environment: development or production |
| `CODEMAFIA_CORS_ORIGINS` | Allowed frontend origins |
| `CODEMAFIA_RELEASE_CHALLENGES_FILE` | Private production challenge file location |
| `CODEMAFIA_PUBLIC_MATCHMAKING_ENABLED` | Enable or disable public matchmaking |
| `CODEMAFIA_PUBLIC_BOTS_ENABLED` | Enable or disable automatic bot filling |
| `CODEMAFIA_PHASE_SECONDS` | Configure phase durations for local testing |
| `CODEMAFIA_CHALLENGE_TRY_RULE` | Configure challenge attempt rules; defaults to `PER_PLAYER` |
| `VITE_API_URL` | Backend API origin |
| `VITE_USE_MOCK_API` | Enable browser-only demonstration mode |
| `VITE_MOCK_BOTS` | Enable simulated players in mock mode |

Example local database URI:

```text id="xzfd7j"
postgresql://127.0.0.1:5432/codemafia
```

Example frontend API configuration:

```text id="5yk9xx"
VITE_API_URL=http://127.0.0.1:8000
VITE_USE_MOCK_API=false
VITE_MOCK_BOTS=false
```

Production credentials, private challenge definitions, and voice relay credentials must remain outside the public repository.

Additional production and voice configuration details are available in the [Deployment Guide](docs/DEPLOYMENT.md).

## Testing and Verification

CodeMafia was verified through automated backend tests, frontend tests, real PostgreSQL integration tests, multiplayer browser scenarios, and hosted production verification.

### Final Automated Testing Results

| Test Suite | Result |
|---|---:|
| Backend — Pytest | 515 passed |
| Frontend — Vitest | 265 passed |
| Browser — Playwright | 17 passed |
| **Total Automated Tests** | **797 passed** |

### Hosted Production Verification

| Verification Scenario | Result |
|---|---:|
| Classic private multiplayer | 45/45 passed |
| Data Lab private multiplayer | 57/57 passed |
| Public matchmaking and bots | 9/9 passed |
| Responsive browser interface | 11/11 passed |
| **Total Hosted Checks** | **122/122 passed** |

The automated test count and hosted verification checks are separate results.

Additional verification included:

- Backend, Frontend, and Integration GitHub Actions checks.
- TypeScript type checking.
- Production build validation.
- Ruff linting and formatting.
- PostgreSQL migration and rollback testing.
- Authorization and role privacy testing.
- Challenge answer-exposure checks.
- Controlled database persistence and restart testing.
- Cross-browser and responsive layout testing.

The latest recorded dependency audits reported no known vulnerabilities at the audited revision.

### Running Tests

Configure a disposable PostgreSQL test database before running backend or browser tests.

Never run automated database tests against the production database.

Backend:

```bash id="1de8ch"
.venv/bin/python -m pytest backend/tests -q
```

Frontend:

```bash id="ug0b6v"
cd frontend
npm test
npm run typecheck
npm run build
```

Browser testing:

```bash id="dfmlb4"
npx playwright install chromium
npm run test:e2e
```

Browser integration tests require the local test database and development challenge configuration described in the [QA and Testing Guide](docs/QA_CHECKLIST.md).

See [MVP Verification](docs/MVP_VERIFICATION.md) for detailed testing evidence and [GitHub Actions](https://github.com/jgb23002/CodeMafia/actions) for continuous integration results.

## Deployment

CodeMafia is deployed as a full-stack multiplayer application using Render and Neon PostgreSQL.

| Service | Platform |
|---|---|
| Frontend | Render Static Site |
| Backend | Render Web Service |
| Database | Neon PostgreSQL |
| Database Schema | Version 12 |
| Communication | HTTPS and secure WebSockets |

**Live Application:** https://codemafia-web.onrender.com

**API Health:** https://codemafia-api.onrender.com/health

The production deployment was verified on December 9, 2026, including database connectivity, both challenge decks, hosted multiplayer gameplay, public matchmaking, and responsive browser functionality.

The [Deployment Guide](docs/DEPLOYMENT.md) contains production setup instructions, environment configuration, database migration safeguards, private challenge configuration, voice infrastructure, and recovery procedures.

## Peer Evaluation and Improvements

CodeMafia received 34 peer evaluations following the Web App Demo on December 3, 2026.

The application achieved an overall average rating of **4.86/5** and an overall median rating of **5/5**.

| Evaluation Criterion | Average Score |
|---|---:|
| Ease of Use | 4.91/5 |
| Functionality | 4.94/5 |
| Design and Appearance | 4.85/5 |
| Usefulness | 4.74/5 |
| Features and Completeness | 4.88/5 |
| Overall Impression | 4.85/5 |

One Features and Completeness rating was left unanswered and excluded from the corresponding calculation.

Evaluators particularly appreciated the combination of programming education and social deduction, clean interface, multiplayer gameplay, coding challenges, automated bots, and convenient QR-code access.

Following peer feedback, improvements included:

- Interactive tutorial and offline practice.
- Text chat and improved voice communication controls.
- Skip Discussion and Skip Vote options.
- Player avatars and remembered preferences.
- Improved mobile layouts and grouped interface controls.
- More cohesive round missions and objectives.
- Improved connection retry behavior.

Additional usability improvements included challenge-solver notifications, leave-game confirmation, expanded role abilities, and challenge deck selection.

Larger multiplayer rooms, additional authentication methods, adaptive challenge difficulty, and further physical-device testing remain potential future improvements.

See the [Peer Feedback and Implementation Record](docs/PEER_FEEDBACK_IMPLEMENTATION.md) for the complete evaluation results and implemented changes.

## Security and Privacy

CodeMafia uses server-authoritative gameplay and room-specific authentication to protect application data and gameplay integrity.

- Each private authentication token identifies one room-specific player seat.
- Authentication tokens are transmitted through authorization headers or the initial voice-signaling message, never through URLs.
- Secret roles are controlled by the backend and remain private until final role disclosure.
- Open challenge solutions and raw private answer-key objects are not exposed to unauthorized clients.
- Private Classic production challenges remain outside the public repository and frontend builds.
- Submitted challenge code is never executed.
- Database queries use parameterized SQL.
- Room-level database locking protects concurrent gameplay actions.
- Request validation and safe error handling protect application boundaries.
- Chat and voice signaling are isolated to authenticated room participants.
- Player names and chat messages are rendered as plain text.
- The application does not record voice audio.

These safeguards support the application's current security requirements but do not constitute a comprehensive independent security audit.

## Known Limitations

- Each match supports exactly four player seats.
- Private matches require four human players.
- The application does not include global user accounts or cross-device credential recovery.
- Saved room credentials and match history access depend on the same browser.
- The backend runs as a single instance, and gameplay synchronization uses polling rather than server-pushed game-state updates.
- Direct WebRTC connections may expose network addresses to other participants.
- Voice functionality depends on browser compatibility, microphone permissions, and network conditions.
- Physical microphone testing across separate networks and production TURN relay verification remain outstanding.
- Responsive browser testing has passed, but physical mobile-device and keyboard testing remains outstanding.
- Production monitoring, general per-client rate limiting, token expiration policies, and long-term data retention remain operational considerations.
- A production API restart during an active match has not been independently verified.
- Large-scale concurrent usage has not been independently evaluated.

These limitations are documented to distinguish verified functionality from future development and operational improvements.

## Supporting Documentation

| Document | Description |
|---|---|
| [Game Specification](SPECIFICATION.md) | Gameplay rules and functional requirements |
| [API Documentation](API.md) | REST API endpoints and voice-signaling contract |
| [Database Documentation](DATABASE.md) | Database schema, persistence, migrations, and challenge seeds |
| [Architecture](docs/ARCHITECTURE.md) | System architecture and implementation structure |
| [Game and Technical Decisions](docs/DECISIONS.md) | Technical and gameplay design decisions |
| [Role Abilities](docs/ROLE_ABILITIES.md) | Character abilities and usage restrictions |
| [Deployment Guide](docs/DEPLOYMENT.md) | Production hosting, configuration, and maintenance |
| [MVP Verification](docs/MVP_VERIFICATION.md) | Functional requirements and testing evidence |
| [QA and Testing Guide](docs/QA_CHECKLIST.md) | Testing procedures, issue resolutions, and remaining checks |
| [Peer Feedback](docs/PEER_FEEDBACK_IMPLEMENTATION.md) | Evaluation results and implemented improvements |
| [Team Contributions and AI Use](docs/CONTRIBUTIONS_AND_AI_USE.md) | Individual contributions and AI-assisted development |
| [Frontend Documentation](frontend/README.md) | Frontend setup, configuration, and commands |
| [Contribution Guidelines](CONTRIBUTING.md) | Development workflow and code-quality expectations |

## AI-Assisted Development

CodeMafia was developed as part of an Agentic Programming course, using a human-directed, AI-assisted development approach.

AI tools, including ChatGPT, OpenAI Codex, and Claude Code, were used during documented development activities for planning, requirement refinement, code generation, debugging, testing, documentation, and integration.

AI agents generated a substantial portion of the application's code, tests, and documentation. Human contributors defined requirements, directed development, evaluated generated implementations, tested functionality, resolved issues, and made integration decisions.

Verification included targeted code inspection, automated testing, real database integration testing, browser scenarios, and hosted gameplay evaluation. A comprehensive line-by-line review of all AI-generated code was not performed.

Individual AI usage is documented where supported by the available contribution records. The use of every listed AI tool by every team member is not assumed.

Additional information is available in [Team Contributions and AI Use](docs/CONTRIBUTIONS_AND_AI_USE.md).

## Acknowledgments

CodeMafia was developed by Team 10 for CSE 4095 — Special Topics: Agentic Programming at the University of Connecticut.

We thank our professor and classmates for their guidance, participation, playtesting, and constructive feedback throughout the development process.

Their feedback contributed to improvements in gameplay, usability, communication, and the overall application experience.

---

**CodeMafia: Escape the System**

*Think together. Solve the challenges. Find the Mafia. Escape the system.*

**[Play CodeMafia](https://codemafia-web.onrender.com)**