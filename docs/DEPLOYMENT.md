# Deployment

Deploy a reviewed commit on `main`. The Render static site uses a separate Render
API backed by Neon PostgreSQL. [Frontend](https://codemafia-web.onrender.com) ·
[API readiness](https://codemafia-api.onrender.com/health) ·
[Local setup](../README.md#run-locally)

## Current production status

Checked on December 9, 2026, after PR #43, without changing production settings or data:

| Check | Result |
|---|---|
| API readiness (`/health`) | HTTP 200, `database: "ok"`, `schema_version: 12` |
| `/api/challenge-decks` | Lists Classic and Data Lab |
| Frontend | HTTP 200 over HTTPS; HTTP redirects to HTTPS (301). The live bundle hashes (`index-YM3SOSK1.js`, `index-BnOQJGnG.css`) are identical to a local production build of `0c607ec`. |
| API build | Serves the PR #43 deck endpoint at schema 12. No backend change follows `0c607ec` on `main`. The exact Render commit is shown under the service's **Events** tab. |
| Challenge records | Production startup succeeds only when the Classic puzzles match the private release file and the Data Lab rows match the reviewed file, so both decks are intact. |
| Hosted matches | Scripted API clients played three isolated matches with players named `QA Test`: Classic private (Mafia voted out in round 3, 45 checks), Data Lab private (escape at 8 solves in round 4, 57 checks) and a solo public match with three labelled bots (escape in round 5, 9 checks). All passed. A browser check of the deck picker and page width at 360–1920 px passed 11 of 11. See the [hosted checks](QA_CHECKLIST.md#hosted-checks). |

The guarded upgrade output was not kept. Its checks of existing matches, scores and
history are therefore not recorded; the puzzle checks above are verified on every startup.

## Backend setup

Use this procedure when provisioning a new database. For an existing database
that needs a migration, use the [guarded upgrade below](#upgrade-the-existing-render-services).

1. Use the reviewed release, Python 3.11+ and PostgreSQL 16. Install
   `backend/requirements.txt` from the repository root.
2. Provision a dedicated database and role. Set `CODEMAFIA_DATABASE_URL` in the
   backend secret store. Back up existing data before a migration.
3. Set `CODEMAFIA_ENV=production`, `CODEMAFIA_CORS_ORIGINS` to the exact frontend
   HTTPS origin, and `CODEMAFIA_RELEASE_CHALLENGES_FILE` to a readable private
   JSON file outside the checkout on the backend host.
4. Run the database commands before starting the service.

   ```sh
   python -m backend.app.db migrate up
   python -m backend.app.db seed
   python -m backend.app.db seed-deck DATA_LAB   # optional: Gabriella's Data Lab deck
   python -m backend.app.db check
   ```

5. Start `python -m uvicorn backend.app.main:create_app --factory --host 0.0.0.0 --port 8000`.
   Use the platform’s assigned port when applicable. Set the readiness path to
   `/health` and verify HTTP 200 with `database: "ok"` and `schema_version: 12`.

Startup checks the schema version and matches the database puzzle records to the
private file. The release loader requires that file and rejects reused
development answers. Migrations run explicitly. Use a fresh production database
if the existing one contains development fixtures. The seeder refuses to
overwrite different puzzle definitions.

`CODEMAFIA_CHALLENGE_TRY_RULE` defaults to `PER_PLAYER`. The proposed `TEAM_SHARED`
rule can be exercised in local QA pending team agreement. [Challenge testing](QA_CHECKLIST.md#optional-challenge-formats-and-shared-tries)

### Private puzzle content

Use the shape of the [public development fixture](../backend/data/challenges.json),
with the same ten challenge IDs, rounds and kinds and fresh prompts and answers.
Review the private definitions with the team and mount the file through the
backend secret store. Keep release solutions, tokens and database credentials
out of Git, frontend builds and demo material.

## Frontend setup

1. Use Node 22+ and the `frontend/` working directory. Run
   `npm ci` followed by `npm run build`.
2. Before building, set `VITE_USE_MOCK_API=false`, `VITE_MOCK_BOTS=false` and
   `VITE_API_URL` to the final HTTPS API origin.
3. Publish `frontend/dist` only. Configure the site to return `index.html` on
   room and history routes to support direct navigation and refresh.
4. Verify the final HTTPS URL, CORS and room and history deep links. Follow the
   [hosted multiplayer checks](QA_CHECKLIST.md#hosted-checks).

## Upgrade the existing Render services

For a frontend-only release, check that the hosted API is healthy and serves
the same contract. Deploy the reviewed commit to `codemafia-web` and keep the
existing API and database running. Documentation-only changes need no application deploy.

The steps below apply when the deployed API requires the schema 11 upgrade. For the
schema 12 upgrade (challenge decks), follow them with `upgrade-production-012` and the
notes in [Add the Data Lab deck](#add-the-data-lab-deck-schema-012).

1. In the existing `codemafia-api` and `codemafia-web` services, turn **Auto-Deploy**
   off. Record the currently deployed commits and confirm the Neon restore window
   and a tested backup before the maintenance window. Let active games finish.
2. After approval and merge, verify that the clean checkout matches the full `main`
   SHA approved for deployment. Suspend the existing API service,
   confirm it is unavailable over HTTPS, and close other Neon clients to stop
   writes. In Neon's production branch **Connect** panel, record the host with
   pooling disabled. From the repository root, run this in Bash with the existing
   private challenge file. Use the path to that file if it differs from the example.

   ```bash
   (
     set -eu
     read -r -p 'Approved full main SHA: ' release_sha
     test "$(git rev-parse HEAD)" = "$release_sha"
     test -z "$(git status --porcelain)"
     read -r -p 'Direct Neon production hostname: ' production_host
     read -r -s -p 'Direct Neon production URI: ' CODEMAFIA_DATABASE_URL
     printf '\n'
     export CODEMAFIA_DATABASE_URL CODEMAFIA_ENV=production
     export CODEMAFIA_RELEASE_CHALLENGES_FILE="$HOME/.local/share/codemafia/production/codemafia-release-challenges.json"
     test -r "$CODEMAFIA_RELEASE_CHALLENGES_FILE"
     .venv/bin/python -m backend.app.db upgrade-production-011 --neon-host "$production_host"
   )
   ```

   The upgrader validates the endpoint, schema history, existing private puzzles
   and tracked rows in one transaction. It applies the pending migrations through
   011 from schema 007, 008, 009, or 010. Seats upgraded from before 009 receive
   the default avatar. Migration 010 adds a private ability ledger and sabotage
   amount. Migration 011 preserves chat and report sender details and adds
   system messages. The guard preserves inactive matches. An old in-progress time
   sabotage with no recorded amount cannot be restored if that match is resumed.
   If the guard reports a different starting schema, confirm the deployed release
   and review the prerequisite upgrade before continuing. Existing production puzzles
   remain in place and this procedure requires no seeding.
3. Keep the existing production settings, including the private puzzle file.
   Resume `codemafia-api`, deploy the approved commit and check
   `https://codemafia-api.onrender.com/health` for HTTP 200 and
   `{"status":"ok","database":"ok","schema_version":11}`. Then deploy the
   same commit to `codemafia-web` and test `https://codemafia-web.onrender.com`.
   Reopen existing history, then run the [hosted multiplayer checks](QA_CHECKLIST.md#hosted-checks)
   and [role-ability checks](QA_CHECKLIST.md#role-abilities-and-room-communication).
   [Render deploy controls](https://render.com/docs/deploys)
4. If the API fails after the migration, check startup logs for database connectivity,
   schema or private puzzle validation failures. Keep the database at schema 011
   while investigating. Repair the configuration or deploy a
   reviewed build compatible with 011. Previous API builds may reject the new
   schema at startup. A Render rollback changes only the service
   build. For database recovery, first verify the pre-upgrade restore point on a
   separate Neon branch and account for any writes made after it.
   [Render rollbacks](https://render.com/docs/rollbacks)
   [Neon instant restore](https://neon.com/docs/postgres/backup-restore/branch-restore)

## Add the Data Lab deck (schema 012)

Migration 012 lets a private-room host choose Gabriella's Data Lab deck. It only adds a
deck registry and a deck column to `challenges` and `sessions`. Existing puzzles, matches,
scores and history stay as they are, and every existing room and puzzle joins the
`STANDARD` deck. No Render environment variable changes, and the private challenge file
is unchanged.

An API build with migration 012 refuses to start until Neon is at schema 012, and the
schema 011 API refuses to start once Neon is at 012. Keep **Auto-Deploy** off and
deploy the API immediately after the upgrade.

1. Follow steps 1–2 of [Upgrade the existing Render services](#upgrade-the-existing-render-services)
   with `upgrade-production-012` in place of `upgrade-production-011`. The guard
   accepts a starting schema of 007–011, refuses if the stored puzzles differ from the
   private file, and confirms that every existing record is unchanged.
2. In the same shell, with the same variables, add the deck. This inserts ten rows and
   changes nothing else. Running it again inserts nothing.

   ```bash
   .venv/bin/python -m backend.app.db seed-deck DATA_LAB
   .venv/bin/python -m backend.app.db check
   ```

   Skip this step to keep the upgrade schema-only. Hosts then see no deck choice, and
   the deck can be added later the same way.
3. Resume and deploy the API, check `/health` for `schema_version: 12`, then deploy
   `codemafia-web`, as in step 3 above. `https://codemafia-api.onrender.com/api/challenge-decks`
   should list Classic and Data Lab. Create a private room with each deck and confirm
   that public matches still use Classic.
4. To roll back, deploy the previous API build only after
   `migrate down --allow-data-loss` on a verified Neon branch. The 012 rollback stops if
   any room played the Data Lab deck, so prefer a forward fix.

The Data Lab answers are in this public repository. That is why the deck is offered
only for private rooms and is never part of the private release set. Production
startup accepts it only when its rows match the reviewed file exactly.

## Online matchmaking and voice

1. Keep the API at one Render instance and one Uvicorn worker while signaling is
   in memory. Starting at the repository root, run
   `python -m uvicorn backend.app.main:create_app --factory --host 0.0.0.0 --port "$PORT" --workers 1 --ws-max-size 12288`.
   Render uses `wss` on the same public service port as HTTP. An idle free service
   may need to wake before readiness succeeds. Instance replacement closes signaling
   sockets. Wait for readiness and use
   **Reconnect voice** if a socket drops and the automatic retries give up.
   [Render WebSockets](https://render.com/docs/websocket)
   [Render free-service limits](https://render.com/docs/free)
2. Start with private voice. Set `CODEMAFIA_VOICE_ENABLED=true`,
   `CODEMAFIA_VOICE_RELAY_ONLY=false`, `CODEMAFIA_VOICE_PUBLIC_ENABLED=false` and
   `CODEMAFIA_VOICE_PUBLIC_RELAY_ONLY=true`. Set `CODEMAFIA_VOICE_STUN_URLS` to
   `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302`.
   Leave TURN settings unset for this rollout. Direct WebRTC can expose network
   addresses to the other players and can fail on restrictive networks. STUN
   helps discover addresses. Microphone capture requires consent on HTTPS or localhost.
   [Google WebRTC validator](https://developers.home.google.com/tools/webrtc-validator)
   [Browser microphone requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
3. For a public voice pilot, confirm the provider's current traffic allowance
   and overage terms. To use Turnix, set the API token in Render's backend
   as `CODEMAFIA_VOICE_TURNIX_TOKEN`.
   Eligible relay-only participants receive 30-minute ICE credentials, enough for a full match. When
   the provider rejects requests at its quota, gameplay continues and public
   voice stays unavailable.
   [Turnix pricing](https://turnix.io/#pricing)
   [Turnix limits](https://turnix.io/docs/concepts/usage-limits)
   [Turnix ICE credentials](https://turnix.io/docs/api-reference/credentials)

   For existing coturn hosting, use `CODEMAFIA_VOICE_TURN_URLS` and the backend
   `CODEMAFIA_VOICE_TURN_SECRET` with the Turnix token unset. Configure coturn
   with `use-auth-secret`, the matching `static-auth-secret`, a public address,
   TLS and a bounded relay port range. Use a separate TURN host with public relay
   ports. Optional `CODEMAFIA_VOICE_STUN_URLS` contains comma-separated STUN URLs
   for discovery. STUN cannot relay media.
   [coturn configuration](https://github.com/coturn/coturn/wiki/turnserver)
   [Render port binding](https://render.com/docs/web-services#port-binding)
4. Keep `CODEMAFIA_VOICE_PUBLIC_RELAY_ONLY=true` for public play. Direct peer
   connections can expose network addresses. Relay-only requires TURN and sends
   all audio through the relay. Check the selected route in browser WebRTC stats
   during the [four-device voice smoke test](QA_CHECKLIST.md#hosted-checks).
   For a coordinated private relay check, temporarily set
   `CODEMAFIA_VOICE_RELAY_ONLY=true`. Once two-way relay audio passes across
   separate networks, restore it to `false`, set `CODEMAFIA_VOICE_PUBLIC_ENABLED=true`
   and repeat the public smoke test. Production rejects direct public voice.
5. The browser derives the secure signaling URL from the existing HTTPS
   `VITE_API_URL`. Voice changes require only backend settings. Confirm `/health`
   returns HTTP 200 and the expected schema version after redeploying the API.

### Reviewing room reports

The project operator reviews reports through a read-only Neon console query.
Check channel, category and participant names before taking action. Text reports
can be reviewed alongside the room's saved chat. Audio is never recorded. A report
records an allegation and stays with the room even if an individual waiting seat
leaves. Room deletion removes its chat and reports. Keep the records private.

```sql
SELECT session_id, channel, reporter_name, reported_name, category, created_at
FROM voice_reports
ORDER BY created_at DESC;
```

## Public release checklist

| Item | Status | Evidence or next step |
|---|---|---|
| TLS and readiness | Done | The frontend and API are served over HTTPS, and HTTP redirects to HTTPS. `/health` checks the database and schema ([status](#current-production-status)). |
| Monitoring | Open | No uptime alert is recorded. Optionally add a Render health-check notification or an external uptime monitor. |
| Production log review | Open | No recorded check. Search the Render API logs for credentials, tokens and answer text after a hosted match. |
| Ingress limits | Partly done | Request bodies (16 KB by default) and voice-signaling frames are size-limited. Public matchmaking and chat are rate-limited. A general per-client request limit is not configured; decide whether public play needs one. |
| Database access, backup and restore | Open | Confirm the Neon restore window and that a pre-upgrade backup branch exists, and record both. Access uses one dedicated connection string in Render's secret store. |
| Public waiting-seat expiry | Done | Waiting seats expire 35 seconds after their last heartbeat. Covered by `test_presence_expiry_and_waiting_leave`. |
| Room retention | Open decision | The [cleanup command](../DATABASE.md#completed-session-retention) previews and removes completed rooms older than a chosen age (tested). No schedule or retention period has been chosen. |
| Hosted browser, reconnect, privacy and restart results | Partly done | Scripted hosted matches covered roles, rounds, answers, scoring, saved results, reconnect and privacy ([results](QA_CHECKLIST.md#hosted-checks)). An API restart during a match and physical devices are not tested. |

For rollback, restore a reviewed application release with a compatible schema.
Review a database restore plan before undoing a production migration. The
[database guide](../DATABASE.md) covers retention and disposable rollback checks.
