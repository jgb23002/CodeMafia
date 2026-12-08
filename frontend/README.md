# Frontend development

The browser client uses React 18, TypeScript, Vite, and React Router 7. Follow the [root setup](../README.md#run-locally) for Node 22+, dependencies and the live API.

| Script | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run typecheck` | Check TypeScript without building |
| `npm run build` | Type-check, build `dist/` and check it for development answer markers |
| `npm test` | Run Vitest once |
| `npm run test:watch` | Watch tests |
| `npm run coverage` | Run Vitest with a v8 coverage report in `coverage/` |
| `npm run test:e2e` | Run the [real four-player browser checks](../docs/QA_CHECKLIST.md) |

## API configuration

The [API factory](src/api/index.ts) selects a [GameApi](src/api/types.ts) adapter at startup. Restart Vite after changing local environment settings. Hosted builds take these values at build time.

| Variable | Example default | Behavior |
|---|---|---|
| `VITE_API_URL` | `http://127.0.0.1:8000` | Local example for the [live HTTP adapter](src/api/httpApi.ts) |
| `VITE_USE_MOCK_API` | `false` | `true` selects the [browser-only demo](src/api/mockApi.ts) |
| `VITE_MOCK_BOTS` | `false` | In mock mode, adds simulated players at roughly 1.5-second intervals |

The live frontend origin must match the backend’s CORS configuration.
The [API contract](../API.md) documents the wire format. During a match, leaving
clears the active tab's seat and keeps a recent seat for reconnect. Leaving
before the start releases the waiting seat.

### Offline demo

Open four tabs in one browser profile with mock bots disabled. Tabs share mock room state through `localStorage`. Clear the site’s local storage to reset the mock. All mock roles and credentials are visible in the browser, so use the live API to test privacy.

| Mock code | Behavior |
|---|---|
| `PACKED` | Full room |
| `EXPRD9` | Expired room, a mock-only state |
| `STARTD` | Already started |
| Other unused valid code | Room missing |

## Source map

- `src/api/` holds adapters, API types and normalized errors.
- `src/components/`, `src/pages/` and `src/styles/` hold the UI and design tokens.
- `src/hooks/` handles requests and polling. The lobby polls every two seconds and the game every second.
- `src/session/` keeps the current tab's seat and up to four recent seats for reconnect and history. Live bearer tokens travel in authorization headers. The role screen checks the identity from `/state` and conceals the role again on reload.
- `src/test/` has [render helpers](src/test/renderApp.tsx) that inject a fake `GameApi` for unit tests. `e2e/` exercises the real backend.
