# Final demo plan

Target length: about 8–10 minutes plus questions. **Draft:** confirm the speaking order
and the demo date/time with the team; the times below assume a 10-minute slot.

## Setup (do this 30 minutes before)

1. One laptop runs the backend and frontend from `main` (after the integration PR merges)
   using the fast demo timings, so a whole game fits in the slot:
   ```sh
   export CODEMAFIA_PHASE_SECONDS=8,60,20,20,6   # sabotage, challenge, discussion, voting, results
   .venv/bin/python -m backend.app.db migrate up && .venv/bin/python -m backend.app.db seed
   .venv/bin/python -m uvicorn backend.app.main:create_app --factory --env-file .env
   cd frontend && npm run dev
   ```
2. Open four **separate browser profiles** (or Chrome + Chrome Incognito + Firefox + Safari)
   at http://localhost:5173, one per presenter. Normal tabs in one profile also work,
   because each tab is its own seat.
3. Demo accounts (display names only; there are no passwords): **Jiya** (host),
   **Priyanshi**, **Gabriella**, **Michael**.
4. Share one screen showing the host's browser, with the other three visible side by side.
5. For the development fixtures only, keep a list of answers handy: CM01 `12`, CM02 `HELLO`, CM03 `3`, CM04 `42`,
   CM05 `45`, CM06 `264`, CM07 `16`, CM08 `2K7A`, CM09 `1,2,4`, CM10 `BLUE`.

## Script and speaking order (proposed)

| Time | Speaker | What to show |
|---|---|---|
| 0:00–1:00 | Jiya | Problem, game idea, architecture (React → FastAPI → PostgreSQL), one server-owned timeline |
| 1:00–2:30 | Priyanshi | Create room, join with code from 3 browsers, 4/4 lobby, fifth player rejected, host starts |
| 2:30–3:30 | Jiya | Private role reveal in each browser; roles never leave the server except to their owner; reload a tab to show the seat is kept |
| 3:30–5:00 | Michael | Sabotage: the Mafia hides the clue or cuts time, others can't tell; then results/win logic |
| 5:00–6:30 | Gabriella | Challenges: solve one, enter one wrong answer (−15 s for everyone), shared progress, early close |
| 6:30–7:30 | Priyanshi | Discussion and voting UI: suspicion vote in rounds 1–2; votes stay private, only counts shown |
| 7:30–8:30 | Jiya | Close a tab and select "Rejoin as …"; explain stale actions and cite the release tests in MVP_VERIFICATION.md |
| 8:30–9:30 | Michael | Reveal scores and roles after eliminating Mafia or reaching 8 solves; reopen the result from Match history |
| 9:30–10:00 | Gabriella | AI use and contributions summary, what we'd do next |

Tip: to reach a winner quickly, the team can vote out the Mafia in round 3. Roles are
random every game, so the Mafia player quietly tells the team (e.g. in the team chat)
when round 3 voting opens, and the other three vote for them (3 of 4 votes eliminates).

## Backup plan

| Failure | Backup |
|---|---|
| PostgreSQL/backend won't start | Run the frontend in mock mode: `VITE_USE_MOCK_API=true npm run dev`. The same game runs in the browser. Use four tabs in **one** browser profile, because mock tabs share state through that profile's localStorage. |
| Laptop or network failure | A second team member's laptop has the repo set up and tested the night before. |
| Live demo goes wrong mid-way | Play the pre-recorded screen capture of a full game (record it the day before). |
| A browser loses its seat | Home page → "Reconnect to a game" → "Rejoin as …". |
| Time runs short | Skip to the results by voting out the Mafia in round 3. |

## Rehearsal checklist

- [ ] Full rehearsal with all four speakers at least once, timed.
- [ ] Recording of a complete game saved and playable offline.
- [ ] Backup laptop verified (`pytest`, `npm test`, a game in mock mode).
- [ ] Integration PR merged and CI green on `main`.
