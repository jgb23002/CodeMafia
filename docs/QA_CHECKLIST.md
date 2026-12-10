# Quality Assurance and Testing

CodeMafia was verified through automated testing, database integration testing, browser testing, and hosted multiplayer verification.

## Running the Tests

Use a disposable local PostgreSQL test database. Never run automated database tests against production.

### Backend

```bash
.venv/bin/python -m pytest backend/tests -q
.venv/bin/python -m ruff check backend
.venv/bin/python -m ruff format --check backend
```

### Frontend

```bash
cd frontend
npm test
npm run typecheck
npm run build
```

### Browser Testing

```bash
npx playwright install chromium
npm run test:e2e

PW_PUBLIC_BOTS=true npm run test:e2e
PW_ROLE_ABILITIES=true npm run test:e2e
PW_ROOM_COMMUNICATION=true npm run test:e2e
PW_REAL_MEDIA=true npm run test:e2e
```

Configure the local test database and development challenge decks before running browser tests. See the [README](../README.md#run-locally) for application setup.

## Gameplay Testing Checklist

| Testing Area | Expected Behavior |
|---|---|
| Room Management | Create, join, start, and reconnect successfully. |
| Secret Roles | Four unique roles with private role visibility. |
| Game Synchronization | Consistent rounds, timers, and progress across players. |
| Challenges | Correct answer validation, attempt limits, and penalties. |
| Sabotage | Authorized Mafia actions and usage limits. |
| Voting | Correct majority, elimination, and skip behavior. |
| Winning Conditions | All four winning conditions work correctly. |
| Scoring and History | Accurate scores and persistent match results. |
| Matchmaking and Bots | Public rooms fill and start correctly. |
| Communication | Text chat, voice signaling, and moderation. |
| Role Abilities | Detective, Hacker, and Civilian abilities work correctly. |
| Challenge Decks | Private-room deck selection and Classic-only public matchmaking. |
| Security | Private answers, secret roles, and player credentials are protected from unauthorized access. |
| Responsive Design | Functional desktop and mobile browser layouts. |

## Issues Identified and Resolved

| Issue | Resolution |
|---|---|
| Windows testing configuration | Corrected Python executable path. |
| Mobile layout overflow | Improved notification animations and responsive styling. |
| CSS rendering issues | Corrected stylesheet syntax. |
| Development answers in an earlier frontend build | Corrected build configuration and added answer-exposure checks. |
| Equivalent answers rejected | Implemented answer normalization. |
| Unclear shared timer penalties | Added team-wide penalty notifications. |

Gabriella contributed challenge QA and Windows cross-browser testing, with Chromium, Microsoft Edge, and Firefox each passing 3/3 scenarios in the recorded historical run.

## Hosted Checks

| Verification | Result |
|---|---:|
| Classic private multiplayer | 45/45 passed |
| Data Lab private multiplayer | 57/57 passed |
| Public matchmaking and bots | 9/9 passed |
| Responsive browser testing | 11/11 passed |
| **Total hosted checks** | **122/122 passed** |

## Final Test Results

| Test Suite | Result |
|---|---:|
| Backend — Pytest | 515 passed |
| Frontend — Vitest | 265 passed |
| Browser — Playwright | 17 passed |
| **Total automated tests** | **797 passed** |

Type checking, production build, linting, formatting, database migration testing, and all three GitHub CI checks also passed.

## Remaining Verification

- Physical microphone and cross-network voice testing.
- Production TURN relay verification.
- Physical mobile-device and keyboard testing.
- Production API restart during an authorized isolated match.

Synthetic-audio browser testing has passed, but it does not replace physical microphone testing.

Detailed results are available in [MVP Verification](MVP_VERIFICATION.md), with production configuration documented in [Deployment](DEPLOYMENT.md).