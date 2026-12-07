# Role abilities

CodeMafia keeps four players, five rounds, the existing win conditions and the
original scoring. Every player opens **Private role abilities** during play
to see their own objective, remaining uses and available actions.

| Role | Ability | When and how often |
| --- | --- | --- |
| Mafia | Remove up to 30 seconds from the coming challenge, or hide its escape clue for 30 seconds. | Sabotage phase, at most once per round and three times per match. |
| Detective | Privately learn whether another active player in the room is the Mafia. | Discussion from Round 3, once per match. The result never casts a vote or reveals an innocent role. |
| Hacker | Recover a still-hidden clue or restore the seconds actually removed by sabotage. | During an active Challenge phase. Both choices share one use per match. |
| Civilian | Add exactly 15 seconds to the shared challenge timer, including in rounds without sabotage. | During an active Challenge phase, once per match. |

The server checks the authenticated seat, current role, target, phase and clock.
It locks the room while storing an ability and its effects. A rejected request
uses none of the allowance. Repeating the same request ID in the same seat
returns its existing receipt and applies no second effect. Mafia sabotage
retains the existing unique per-round record and per-match cap. The Hacker
does not refund that record.

Time changes apply to the persisted challenge deadline. For example, a
40-second round shortened to 15 seconds has 25 seconds available for recovery.
Elapsed time and wrong-answer penalties still count. Neither support ability
reopens a solved round or expired clock. The Detective can reopen the private
result after refresh while active, and investigation does not move the shared
state version. The other abilities publish only neutral event types and rounds.
The frontend announces each new public event once and skips prior events on reload.
Full roles remain available on the final results screen.

Bot Mafia favours clues early, favours time cuts in elimination rounds, and avoids
time cuts that would remove no seconds. The Hacker bot tries an
early recovery when needed, the Civilian bot waits until the timer is low, and
the Detective bot can favour a confirmed suspect only after investigating.
Bots and people use the same server validation. The new abilities award no
points. Automated full-match runs exercise varying human and bot counts. Use
four-human playtests to judge strategy and balance.

## Run locally with a separate database

Use Python 3.11+, Node 22+, and local PostgreSQL 16. From the repository root:

```sh
git switch feature/unique-role-abilities
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
createdb -h 127.0.0.1 codemafia_abilities_test
export CODEMAFIA_ENV=development CODEMAFIA_RELEASE_CHALLENGES_FILE=
export CODEMAFIA_DATABASE_URL=postgresql://127.0.0.1:5432/codemafia_abilities_test
export CODEMAFIA_CORS_ORIGINS=http://127.0.0.1:5174
export CODEMAFIA_PUBLIC_MATCHMAKING_ENABLED=true CODEMAFIA_PUBLIC_BOTS_ENABLED=true
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m backend.app.db check
.venv/bin/python -m uvicorn backend.app.main:create_app --factory --host 127.0.0.1 --port 8001
```

In a second terminal:

```sh
cd frontend
npm ci
VITE_USE_MOCK_API=false VITE_MOCK_BOTS=false VITE_API_URL=http://127.0.0.1:8001 \
  npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Open `http://127.0.0.1:5174`. **How to Play** has offline practice for all four roles.
In a real private room, join from four separate browser profiles and use each seat
after the private reveal. Use two different rooms to exercise both Hacker options.
A public match fills with bots if enough humans do not join. The real game always
assigns roles on the server.

The standalone browser-only demo continues to play the classic simulation.
Use How to Play for offline ability drills or the real API to test the abilities in a match.

## Checks and deployment

Run the regression commands in the [README](../README.md#checks). Run the
four-browser scenarios with `PW_ROLE_ABILITIES=true npm run test:e2e` from
`frontend/`, pointing `CODEMAFIA_DATABASE_URL` at a migrated, seeded local test
database. The scenarios include timer synchronization, mobile controls, private
investigation after refresh, and clue recovery.

Migration 010 adds only a table and nullable sabotage amount. After review and
merge, use the [guarded existing-service upgrade](DEPLOYMENT.md#upgrade-the-existing-render-services).
It applies all pending migrations through 011 from schema 007, 008, 009, or 010,
preserves saved matches, and checks the existing private challenge file without
reseeding. The release uses the existing dependencies, environment variables,
startup commands, and WebRTC settings. Verify schema 11 on the deployed API
before deploying the frontend. Rehearse all four roles and real-device voice
before a public rollout.

The local baseline had 450 backend tests, 245 frontend tests and nine Chromium
scenarios passing. The feature has 473 backend and 249 frontend tests passing.
The new backend tests cover room-seat
authorization boundaries, exact timer arithmetic, concurrent spending, bot
actions, and upgrades from schemas 007–009. The browser scenarios use
disposable PostgreSQL and synthetic audio. Device microphones and human
strategy still need a playtest.
