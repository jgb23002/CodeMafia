# CodeMafia Frontend

The CodeMafia frontend is built using React 18, TypeScript, Vite, and React Router 7. It provides a responsive multiplayer gaming interface with real-time game-state synchronization, private roles, challenges, voting, matchmaking, and communication features.

## Getting Started

Requirements:

- Node.js 22 or newer
- npm
- Running CodeMafia backend for live multiplayer

```bash
npm ci
npm run dev
```

See the [main README](../README.md#run-locally) for complete application setup.

## Available Commands

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run typecheck` | Check TypeScript |
| `npm run build` | Create and validate the production build |
| `npm test` | Run frontend tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run coverage` | Generate a test coverage report |
| `npm run test:e2e` | Run Playwright browser tests |

## Environment Configuration

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_URL` | `http://127.0.0.1:8000` | Backend API URL |
| `VITE_USE_MOCK_API` | `false` | Enable browser-only demonstration mode |
| `VITE_MOCK_BOTS` | `false` | Enable simulated players in mock mode |

Restart the development server after changing environment variables. Production builds use environment values configured at build time.

The frontend origin must match the backend CORS configuration.

## Project Structure

| Directory | Purpose |
|---|---|
| `src/api/` | API adapters, types, and error handling |
| `src/components/` | Reusable interface components |
| `src/pages/` | Application screens |
| `src/styles/` | Styling and design system |
| `src/hooks/` | API requests and state synchronization |
| `src/session/` | Player identity, reconnection, and saved room credentials |
| `src/test/` | Frontend testing utilities |
| `e2e/` | Playwright browser integration tests |

## Offline Demo

Mock mode allows browser-only gameplay without a running backend. It uses local browser storage and simulated game state.

Use the live backend for multiplayer, authorization, role privacy, and database persistence testing.

## Documentation

- [Main README](../README.md)
- [API Documentation](../API.md)
- [QA and Testing Guide](../docs/QA_CHECKLIST.md)
- [Deployment Guide](../docs/DEPLOYMENT.md)