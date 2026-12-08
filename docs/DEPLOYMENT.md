# Deployment

Deploy only a reviewed commit on `main`. See [MVP verification](MVP_VERIFICATION.md)
for release evidence and the [peer feedback report](PEER_FEEDBACK_IMPLEMENTATION.md)
for evaluation findings. The [Render static site](https://codemafia-web.onrender.com)
uses the [Render API](https://codemafia-api.onrender.com/health) backed by Neon
PostgreSQL. This guide covers hosting and upgrades. For development use the
[README](../README.md#run-locally) and a local database.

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
   python -m backend.app.db check
   ```

5. Start `python -m uvicorn backend.app.main:create_app --factory --host 0.0.0.0 --port 8000`.
   Use the platform’s assigned port when applicable. Set the readiness path to
   `/health` and verify HTTP 200 with `database: "ok"` and `schema_version: 11`.

Startup checks the schema version and matches the database puzzle records to the
private file. The release loader requires that file and rejects reused
development answers. Migrations run explicitly. Use a fresh production database
if the existing one contains development fixtures. The seeder refuses to
overwrite different puzzle definitions.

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
4. Verify the final HTTPS URL, CORS, deep links and a full four-player hosted
   match. Restart the API and reopen the match from a saved seat.

## Upgrade the existing Render services

For a frontend-only release, check that the hosted API is healthy and serves
the same contract. Deploy the reviewed commit to `codemafia-web` and keep the
existing API and database running. Documentation-only changes need no application deploy.

The steps below apply when the deployed API requires the schema 11 upgrade.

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
3. This release adds no environment variables or dependencies. Keep the existing
   database, private puzzle, Python, CORS, matchmaking, voice and build settings.
   Resume `codemafia-api`, deploy the approved commit and check
   `https://codemafia-api.onrender.com/health` for HTTP 200 and
   `{"status":"ok","database":"ok","schema_version":11}`. Then deploy the
   same commit to `codemafia-web` and test `https://codemafia-web.onrender.com`.
   Verify existing history and do a four-player private match and a public bot
   match. Check role abilities, anonymous recovery notices, private investigation,
   chat, reconnect and final scores.
   [Render deploy controls](https://render.com/docs/deploys)
4. If the API fails after the migration, keep the database at schema 011 and
   diagnose the startup failure. Prefer repairing the configuration or deploying a
   reviewed build compatible with 011. Previous API builds may reject the new
   schema at startup. A Render rollback changes only the service
   build. For database recovery, first verify the pre-upgrade restore point on a
   separate Neon branch and account for any writes made after it.
   [Render rollbacks](https://render.com/docs/rollbacks)
   [Neon instant restore](https://neon.com/docs/postgres/backup-restore/branch-restore)

## Online matchmaking and voice

1. Keep the API at one Render instance and one Uvicorn worker while signaling is
   in memory. Starting at the repository root, run
   `python -m uvicorn backend.app.main:create_app --factory --host 0.0.0.0 --port "$PORT" --workers 1 --ws-max-size 12288`.
   Keep the exact frontend HTTPS origin in CORS. Render supports `wss` on the same
   public port as HTTP. Free services can sleep after 15 minutes without traffic.
   Instance replacement closes signaling sockets. Wait for readiness and use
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
   during the [four-device voice smoke test](QA_CHECKLIST.md#public-matchmaking-and-voice).
   For a coordinated private relay check, temporarily set
   `CODEMAFIA_VOICE_RELAY_ONLY=true`. Once two-way relay audio passes across
   separate networks, restore it to `false`, set `CODEMAFIA_VOICE_PUBLIC_ENABLED=true`
   and repeat the public smoke test. Production rejects direct public voice.
5. The browser derives the secure signaling URL from the existing HTTPS
   `VITE_API_URL`. Voice changes require only backend settings. Confirm `/health`
   returns HTTP 200 and schema 11 after redeploying the API.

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

- [ ] Verify TLS, readiness, and monitoring. Check production logs for credentials and answer keys.
- [ ] Review ingress request limits, database access, backup and restore, and retention before public exposure.
- [ ] Confirm public waiting-seat expiry and review retention for active and completed rooms.
- [ ] Record hosted browser, reconnect, privacy and restart results using the [QA checklist](QA_CHECKLIST.md).

For rollback, restore a reviewed application release with a compatible schema.
Review a database restore plan before undoing a production migration. The
[database guide](../DATABASE.md) covers retention and disposable rollback checks.
