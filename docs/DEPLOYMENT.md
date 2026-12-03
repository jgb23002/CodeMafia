# Deployment

The integrated release is on `main`. Local PostgreSQL and browser verification
are recorded in the [MVP verification guide](MVP_VERIFICATION.md). Repeat the
required smoke tests on the public HTTPS frontend, API and hosted database.

## Backend setup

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
   `/health` and verify HTTP 200 with `database: "ok"` and `schema_version: 6`.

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

## Upgrade the existing Render services from schema 005 to 006

1. In the existing `codemafia-api` and `codemafia-web` services, turn **Auto-Deploy**
   off. Record the currently deployed commits and confirm the Neon restore window
   and a tested backup before the maintenance window. Let active games finish.
2. Merge the reviewed release and verify the final `main` commit. Apply migration
   006 from that checkout using the direct Neon connection and production settings.
   The migration preserves existing rooms and leaves the puzzle definitions intact.
   If the approved private puzzle file already matches the database, skip seeding.
   Keep the previous API build available as a rollback reference. It expects schema
   005 and can fail on restart once Neon reaches schema 006.
3. In the existing API service, save `CODEMAFIA_PUBLIC_MATCHMAKING_ENABLED=true`
   and `CODEMAFIA_VOICE_ENABLED=false` with **Save only**. Preserve the existing
   database, private puzzle, Python and CORS configuration. Deploy the verified
   commit to `codemafia-api` and check `/health` for HTTP 200 and schema 6. Then
   build and deploy the same commit to `codemafia-web` and test the existing URL.
   [Render deploy controls](https://render.com/docs/deploys)
4. If the API fails after the migration, keep the database at schema 006 and
   diagnose the startup failure. Prefer repairing the configuration or deploying a
   reviewed build compatible with 006. A Render rollback changes only the service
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
   **Reconnect voice** if a socket drops during discussion.
   [Render WebSockets](https://render.com/docs/websocket)
   [Render free-service limits](https://render.com/docs/free)
2. Enable voice independently with `CODEMAFIA_VOICE_ENABLED=true` after relay,
   cross-network audio, privacy and moderation have been verified. For the initial
   rollout, keep it explicitly false while retaining matchmaking, polling and voting.
   Microphone capture requires consent on HTTPS or localhost.
   [Browser microphone requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
3. For cross-network tests, set `CODEMAFIA_VOICE_STUN_URLS` to your comma-separated
   STUN URLs. STUN helps discover addresses and cannot relay media. For reliable
   fallback, use a coturn service reachable from both networks. Configure coturn
   with `use-auth-secret`, a matching `static-auth-secret`, a public address, TLS
   and a bounded relay port range. Set `CODEMAFIA_VOICE_TURN_URLS` and store the
   secret as `CODEMAFIA_VOICE_TURN_SECRET` in Render's backend environment only.
   Example TURN URLs are `turn:turn.example.org:3478` and
   `turns:turn.example.org:5349?transport=tcp`. Use a separate TURN host with
   public relay ports. The Render web service forwards one HTTP port.
   [coturn configuration](https://github.com/coturn/coturn/wiki/turnserver)
   [Render port binding](https://render.com/docs/web-services#port-binding)
4. Consider `CODEMAFIA_VOICE_RELAY_ONLY=true` for public play to reduce
   peer-to-peer network address exposure. Relay-only requires TURN and sends
   all voice traffic through the relay. Coturn uses open-source software and the
   host may charge for compute and network traffic. Browsers receive short-lived
   credentials. As a cost reference, DigitalOcean lists a basic VM at $4/month
   with 500 GiB of transfer. Confirm the selected route through browser WebRTC
   stats before public release.
   [DigitalOcean Droplet pricing](https://www.digitalocean.com/pricing/droplets)
5. Rebuild the frontend with its existing `VITE_API_URL` pointing at the HTTPS
   API. The browser derives the secure signaling URL from it. Check `/health`
   for schema 6 and HTTP 200, then run the
   [four-device voice smoke test](QA_CHECKLIST.md#public-matchmaking-and-voice).
   Leave voice off on the hosted site until the chosen networks pass that test
   if users depend on the relay.

### Reviewing voice reports

The project operator reviews reports through a read-only Neon console query.
Check reported categories and room participation before contacting the relevant
players through the team's agreed channel. A report records an allegation.
Audio is never available for review. Keep report records private.

```sql
SELECT session_id, reporter_id, reported_id, category, created_at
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
