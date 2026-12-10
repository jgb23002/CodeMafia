# Deployment

CodeMafia is deployed using Render for frontend and backend hosting and Neon PostgreSQL for persistent database storage. The application uses separate frontend and backend services, allowing independent deployment and maintenance.

- [Live Application](https://codemafia-web.onrender.com)
- [Backend API Health](https://codemafia-api.onrender.com/health)
- [Local Development Setup](../README.md#run-locally)

## Current Production Status

Production deployment was verified on December 9, 2026, without changing production configuration or existing application records. Hosted gameplay verification created isolated QA test matches.

| Check | Result |
|---|---|
| API readiness | HTTP 200, database connected, schema version 12 |
| Challenge decks | Classic and Data Lab available |
| Frontend availability | HTTP 200 over HTTPS, with HTTP automatically redirected to HTTPS |
| Frontend build | The deployed JavaScript and CSS bundle hashes match the locally verified production build |
| Backend API | Supports both challenge decks and operates with database schema version 12. The exact deployed backend commit can be verified through the Render service's Events tab. |
| Challenge records | Production startup validates the private Classic challenges and the reviewed Data Lab challenge definitions against the database. |
| Classic private multiplayer | 45/45 hosted checks passed |
| Data Lab private multiplayer | 57/57 hosted checks passed |
| Public matchmaking and bots | 9/9 hosted checks passed |
| Responsive browser interface | 11/11 checks passed across screen widths from 360 to 1920 pixels |
| Total hosted verification | 122/122 checks passed |

Hosted verification included three isolated matches using QA test players. The Classic private match ended with Mafia elimination in round three, the Data Lab private match achieved eight successful challenge solves in round four, and the public match with three automated bots achieved an escape in round five.

The original guarded database upgrade output was not retained. Therefore, preservation of pre-existing matches, scores, and history during that upgrade was not independently recorded. Challenge integrity is verified during production startup.

Additional verification details are available in the [QA Checklist](QA_CHECKLIST.md#hosted-checks).

## Backend Setup

The backend uses Python, FastAPI, and PostgreSQL.

The following procedure applies when provisioning a new production database. Existing databases requiring schema changes should use the guarded database upgrade procedures described later in this document.

### Installation and Configuration

1. Use the reviewed application release, Python 3.11 or newer, and PostgreSQL 16 or a compatible supported version.

2. Install backend dependencies from the repository root using `backend/requirements.txt`.

3. Provision a dedicated PostgreSQL database and database role.

4. Configure the following environment variables in the backend hosting service.

| Environment Variable | Purpose |
|---|---|
| `CODEMAFIA_DATABASE_URL` | Secure PostgreSQL database connection string |
| `CODEMAFIA_ENV` | Set to `production` |
| `CODEMAFIA_CORS_ORIGINS` | Exact HTTPS origin of the deployed frontend |
| `CODEMAFIA_RELEASE_CHALLENGES_FILE` | Path to the private production challenge JSON file |

Database credentials and private challenge definitions must remain outside the public repository.

5. Run database migrations and seed the required challenge content before starting the backend.

```bash
python -m backend.app.db migrate up
python -m backend.app.db seed
python -m backend.app.db seed-deck DATA_LAB
python -m backend.app.db check
```

The Data Lab seeding command is required for deployments offering both Classic and Data Lab. It may be omitted for a Classic-only deployment.

6. Start the FastAPI application.

```bash
python -m uvicorn backend.app.main:create_app --factory --host 0.0.0.0 --port 8000
```

Use the hosting platform's assigned port when applicable.

7. Configure `/health` as the readiness endpoint and confirm the expected response:

```json
{
  "status": "ok",
  "database": "ok",
  "schema_version": 12
}
```

Production startup validates the database schema and challenge records. The release loader requires the private production challenge file and rejects reused development answers.

Database migrations must be applied explicitly. The seeding process refuses to overwrite existing challenge definitions that differ from the expected content.

Use a separate production database if an existing database contains development fixtures.

### Challenge Attempt Configuration

The default challenge attempt rule is:

```text
CODEMAFIA_CHALLENGE_TRY_RULE=PER_PLAYER
```

Each player receives three attempts per challenge.

The optional `TEAM_SHARED` rule can be exercised during local quality assurance. It remains disabled by default pending team agreement.

See the [challenge testing documentation](QA_CHECKLIST.md#optional-challenge-formats-and-shared-tries).

### Private Challenge Content

Production Classic challenges must be stored in a private JSON file outside the repository.

The private challenge file follows the structure of the [public development fixture](../backend/data/challenges.json), using the same ten challenge identifiers, rounds, and challenge types, but with separate production prompts and answers.

Private challenge definitions should be reviewed before deployment and mounted through the backend hosting service's secret storage.

The following must never be included in Git commits, frontend builds, AI prompts, or public demonstration materials:

- Private production challenge answers.
- Database credentials.
- Player authentication tokens.
- API credentials.
- Private environment configuration.
- Voice service credentials.

## Frontend Setup

The frontend uses React, TypeScript, and Vite.

1. Use Node.js 22 or newer and navigate to the frontend directory.

```bash
cd frontend
npm ci
```

2. Configure the production environment variables before building.

| Environment Variable | Production Value |
|---|---|
| `VITE_USE_MOCK_API` | `false` |
| `VITE_MOCK_BOTS` | `false` |
| `VITE_API_URL` | `https://codemafia-api.onrender.com` |

3. Build the frontend.

```bash
npm run build
```

4. Publish the generated `frontend/dist` directory through Render's static site hosting.

5. Configure a single-page application rewrite so that direct navigation to room, gameplay, and history routes returns `index.html`.

6. Verify frontend availability, HTTPS, CORS configuration, backend connectivity, and direct navigation to room and history pages.

Follow the [hosted multiplayer checks](QA_CHECKLIST.md#hosted-checks) after deployment.

## Database Upgrade Procedures

The current production database operates at schema version 12.

The following procedures are retained for historical reference, controlled upgrades of older compatible databases, and future maintenance.

**Do not rerun completed migrations against the current production database.**

For frontend-only changes, verify that the existing backend is healthy and continues to support the required API contract. Deploy the reviewed frontend build without modifying the backend or database.

Documentation-only changes do not require application redeployment.

### Preparing for a Database Upgrade

Before performing any production database migration:

1. Disable automatic deployment for the existing `codemafia-api` and `codemafia-web` Render services.
2. Record the currently deployed application commits.
3. Confirm the Neon restore window and verify that a usable backup or restore point exists.
4. Allow active matches to finish.
5. Confirm that the local checkout matches the reviewed release.
6. Suspend the existing backend service and verify that it is unavailable over HTTPS.
7. Close other database clients to prevent concurrent writes.
8. Obtain the direct Neon production connection hostname and connection URI with connection pooling disabled.
9. Confirm that the private production challenge file is available.

### Guarded Upgrade to Schema 011

This procedure applies only to compatible older databases requiring schema version 11.

Run the following from the repository root using Bash:

```bash
(
  set -eu

  read -r -p 'Approved full main SHA: ' release_sha
  test "$(git rev-parse HEAD)" = "$release_sha"
  test -z "$(git status --porcelain)"

  read -r -p 'Direct Neon production hostname: ' production_host
  read -r -s -p 'Direct Neon production URI: ' CODEMAFIA_DATABASE_URL
  printf '\n'

  export CODEMAFIA_DATABASE_URL
  export CODEMAFIA_ENV=production

  export CODEMAFIA_RELEASE_CHALLENGES_FILE="$HOME/.local/share/codemafia/production/codemafia-release-challenges.json"

  test -r "$CODEMAFIA_RELEASE_CHALLENGES_FILE"

  .venv/bin/python -m backend.app.db upgrade-production-011 --neon-host "$production_host"
)
```

Use the actual location of the private challenge file if it differs from the example.

The guarded upgrade validates the database endpoint, migration history, existing private challenge content, and tracked database records within a transaction.

It supports compatible starting schemas 007, 008, 009, and 010.

The migrations introduce player avatar persistence, private role-ability tracking, sabotage recovery information, room communication, moderation records, and system messages.

Existing production challenges remain unchanged. The procedure does not require reseeding the Classic challenge deck.

An older in-progress time sabotage without a recorded sabotage amount cannot be restored if that match is resumed.

If the guard reports an unexpected starting schema or validation failure, stop and investigate before proceeding.

### Deployment Following Schema 011 Upgrade

This procedure requires an application build compatible with schema version 11.

1. Resume the backend service.
2. Deploy the reviewed compatible backend build.
3. Verify that `/health` returns HTTP 200 with schema version 11.
4. Deploy the compatible frontend build.
5. Verify gameplay, existing match history, role abilities, and communication functionality.

A database operating at schema version 11 must not be paired with an application build requiring schema version 12.

See the [Render deployment documentation](https://render.com/docs/deploys).

## Challenge Deck Integration — Schema 012

Schema version 12 introduces support for multiple challenge decks, allowing private-room hosts to select either Classic or Data Lab.

The migration adds a challenge deck registry and deck associations to existing challenges and sessions. Existing rooms and Classic challenges are associated with the `STANDARD` deck.

The migration is designed to preserve existing puzzles, matches, scores, and history. It does not require changes to the existing Render environment variables or the private Classic challenge file.

The backend application requiring schema version 12 will not start against schema version 11. Likewise, the earlier schema 11 backend is incompatible with schema version 12.

Keep automatic deployment disabled during a controlled database upgrade.

### Guarded Upgrade to Schema 012

After completing the database upgrade preparation steps, run the following from the repository root.

The migration, Data Lab seeding, and database verification commands are intentionally executed within the same guarded subshell so that they use the same explicitly configured production database connection and environment variables.

```bash
(
  set -eu

  read -r -p 'Approved full main SHA: ' release_sha
  test "$(git rev-parse HEAD)" = "$release_sha"
  test -z "$(git status --porcelain)"

  read -r -p 'Direct Neon production hostname: ' production_host
  read -r -s -p 'Direct Neon production URI: ' CODEMAFIA_DATABASE_URL
  printf '\n'

  export CODEMAFIA_DATABASE_URL
  export CODEMAFIA_ENV=production

  export CODEMAFIA_RELEASE_CHALLENGES_FILE="$HOME/.local/share/codemafia/production/codemafia-release-challenges.json"

  test -r "$CODEMAFIA_RELEASE_CHALLENGES_FILE"

  .venv/bin/python -m backend.app.db upgrade-production-012 --neon-host "$production_host"

  .venv/bin/python -m backend.app.db seed-deck DATA_LAB

  .venv/bin/python -m backend.app.db check
)
```

The guarded upgrade accepts compatible starting schemas 007 through 011 and rejects the operation if the stored private challenge definitions differ from the private release file.

The Data Lab seeding command inserts ten challenge records. Repeating the seeding command does not create duplicate records.

For a Classic-only deployment, omit the Data Lab seeding command. The Data Lab deck can be added later using the same explicitly verified database configuration.

Environment variables exported inside the guarded subshell are not retained after it exits.

### Deployment Following Schema 012 Upgrade

1. Resume the existing Render backend service.
2. Deploy the reviewed application build compatible with schema version 12.
3. Verify that the API readiness endpoint returns:

```json
{
  "status": "ok",
  "database": "ok",
  "schema_version": 12
}
```

4. Deploy the corresponding frontend build.
5. Verify that the challenge deck endpoint lists both Classic and Data Lab:

https://codemafia-api.onrender.com/api/challenge-decks

6. Create a private match using Classic.
7. Create a private match using Data Lab.
8. Confirm that public matchmaking continues to use Classic.
9. Verify existing match history, scoring, and gameplay functionality.
10. Complete the hosted multiplayer verification checklist.

### Challenge Deck Security

Classic challenges use private production answer definitions that are stored outside the public Git repository.

The Data Lab challenges were authored by Gabriella Luciani and contain publicly available answer definitions. Therefore, Data Lab is restricted to private rooms to preserve fairness in public matchmaking.

Public matchmaking always uses the Classic challenge deck.

Production startup validates the Data Lab records against their reviewed challenge definitions.

## Online Matchmaking and Voice Communication

CodeMafia supports public matchmaking, automatic bot filling, text communication, and WebRTC voice communication.

### Backend Configuration

While voice signaling is maintained in memory, the API should run using one Render instance and one Uvicorn worker.

Start the backend using:

```bash
python -m uvicorn backend.app.main:create_app --factory --host 0.0.0.0 --port "$PORT" --workers 1 --ws-max-size 12288
```

Render supports secure WebSocket connections using the same public service port as HTTP.

An idle free hosting service may require time to restart before readiness checks succeed. Instance replacement closes existing signaling connections.

Players can use the voice reconnection functionality if automatic reconnection attempts are unsuccessful.

See [Render WebSocket documentation](https://render.com/docs/websocket).

### Private Voice Configuration

The recommended initial configuration enables private-room voice communication while keeping public voice disabled until relay infrastructure is verified.

| Environment Variable | Recommended Initial Value |
|---|---|
| `CODEMAFIA_VOICE_ENABLED` | `true` |
| `CODEMAFIA_VOICE_RELAY_ONLY` | `false` |
| `CODEMAFIA_VOICE_PUBLIC_ENABLED` | `false` |
| `CODEMAFIA_VOICE_PUBLIC_RELAY_ONLY` | `true` |

Configure STUN servers using:

```text
CODEMAFIA_VOICE_STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302
```

STUN assists browsers in discovering network addresses for peer-to-peer communication.

Direct WebRTC connections may expose participant network addresses to other participants and may fail on restrictive networks.

Microphone access requires user permission and a secure HTTPS connection or localhost.

See the [browser microphone requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

### Public Voice and TURN Configuration

Public voice communication should use relay-only connections to avoid exposing participants' direct network addresses.

Before enabling public voice, verify the TURN provider's current traffic allowances, usage limits, and potential costs.

For Turnix integration, configure the backend secret:

```text
CODEMAFIA_VOICE_TURNIX_TOKEN
```

Eligible relay-only participants receive temporary ICE credentials with a 30-minute validity period.

If the TURN provider rejects credential requests or reaches its usage limit, gameplay continues while public voice remains unavailable.

For an independently hosted coturn service, configure:

```text
CODEMAFIA_VOICE_TURN_URLS
CODEMAFIA_VOICE_TURN_SECRET
```

Leave the Turnix token unset when using coturn.

Configure coturn with the appropriate authentication secret, public network address, TLS support, and a bounded relay port range.

TURN requires a suitable relay host with accessible network ports. STUN alone cannot relay voice traffic.

Additional resources:

- [Turnix Documentation](https://turnix.io/docs/api-reference/credentials)
- [Turnix Pricing](https://turnix.io/#pricing)
- [coturn Configuration](https://github.com/coturn/coturn/wiki/turnserver)

### Voice Verification

Before enabling public voice:

1. Keep public relay-only communication enabled.
2. Configure and verify the TURN service.
3. Temporarily enable relay-only communication for private-room testing.
4. Test two-way microphone communication across separate physical devices and networks.
5. Inspect browser WebRTC statistics to confirm that audio uses a relay connection.
6. Restore the desired private-room voice configuration.
7. Enable public voice only after relay testing succeeds.
8. Repeat the public multiplayer voice verification.

Production rejects direct public voice communication.

The frontend derives its secure signaling endpoint from the existing HTTPS backend API configuration.

Voice configuration changes require backend configuration updates and redeployment. Verify API readiness after applying these changes.

Physical microphone communication across separate networks and production TURN relay behavior have not yet been independently verified.

## Room Communication and Moderation

Players can communicate using room text chat and supported voice functionality. Reporting and moderation features allow participants to report inappropriate communication.

The project operator can review room reports using a read-only database query.

```sql
SELECT
    session_id,
    channel,
    reporter_name,
    reported_name,
    category,
    created_at
FROM voice_reports
ORDER BY created_at DESC;
```

Reports contain the reported channel, category, participant names, and submission timestamp.

Text-related reports may be reviewed alongside the saved room chat.

Voice audio is not recorded.

A report represents an allegation and remains associated with its room even when an individual waiting player leaves. Deleting a room also removes its associated chat and report records.

Moderation records should remain private and should only be accessed by authorized project operators.

## Security and Production Safeguards

The deployment architecture incorporates several safeguards to protect gameplay integrity and application data.

| Security Area | Implementation |
|---|---|
| HTTPS | Frontend and backend communication use secure HTTPS connections. |
| Database credentials | Stored in the backend hosting service's secret configuration. |
| Player authentication | Room-specific authentication tokens authorize player actions. |
| Secret roles | Role visibility is controlled by the backend. |
| Challenge answers | Private Classic answers remain outside frontend builds and the public repository. |
| Answer validation | Challenge submissions are validated by the backend. |
| Database migrations | Guarded procedures validate the production database before applying changes. |
| Request limits | Request bodies and voice-signaling message sizes are limited. |
| Communication limits | Public matchmaking and chat include rate-limiting controls. |
| Voice privacy | Public voice requires relay-only communication. |
| Dependency security | Dependency audits and automated build checks support release verification. |
| Continuous integration | Backend, Frontend, and Integration checks are required before merging into the main branch. |

These safeguards support the current application but do not replace ongoing monitoring, maintenance, independent security assessment, or future operational improvements.

## Public Release Checklist

The following checklist distinguishes verified deployment functionality from remaining operational improvements.

| Item | Status | Evidence or Next Step |
|---|---|---|
| HTTPS and API readiness | Completed | Frontend and backend are served over HTTPS. API health checks verify database connectivity and schema compatibility. |
| Frontend production deployment | Completed | The live application is accessible and deployed frontend bundle hashes match the locally verified production build. |
| Backend production deployment | Completed | The hosted API responds successfully and supports schema version 12 and both challenge decks. |
| Classic multiplayer gameplay | Completed | Hosted Classic private match verification passed. |
| Data Lab multiplayer gameplay | Completed | Hosted Data Lab private match verification passed. |
| Public matchmaking and bots | Completed | Hosted public matchmaking and automated bot gameplay verification passed. |
| Responsive interface | Completed | Browser verification passed across screen widths from 360 to 1920 pixels. |
| Public waiting-seat expiry | Completed | Waiting seats expire 35 seconds after their most recent heartbeat. Covered by automated presence-expiry testing. |
| Ingress rate limiting | Partially completed | Request bodies, signaling frames, matchmaking, and chat have limits. General per-client request rate limiting remains an operational decision. |
| Production monitoring | Open | Configure uptime alerts or external monitoring if continued public operation requires it. |
| Production log review | Open | Review hosted API logs for unintended exposure of credentials, authentication tokens, and private challenge answers. |
| Database backup and restore | Open | Confirm and record the Neon restore window and availability of a verified pre-upgrade backup or restore point. |
| Authentication token expiration | Open decision | Determine whether additional room-token expiration policies are required for long-term operation. |
| Room retention | Open decision | A tested cleanup command is available, but a production retention schedule has not been established. |
| Physical-device verification | Partially completed | Hosted browser and scripted multiplayer testing passed. Physical mobile-device and keyboard testing remain unverified. |
| Voice communication verification | Partially completed | Voice functionality and signaling are implemented. Physical microphone testing across separate networks and TURN relay verification remain outstanding. |
| Application restart recovery | Partially completed | Reconnection behavior has been tested. A production API restart during an active match has not been independently verified. |

Additional information is available in the [QA Checklist](QA_CHECKLIST.md) and [Database Documentation](../DATABASE.md).

## Rollback and Recovery

Production recovery must account for both application versions and database schema compatibility.

A Render application rollback changes the deployed application build but does not automatically reverse database migrations.

If a production deployment fails:

1. Review backend startup logs.
2. Check database connectivity and environment configuration.
3. Verify the expected database schema version.
4. Confirm that private challenge definitions match the database.
5. Identify whether the failure requires configuration repair, a compatible application build, or database recovery.

Prefer a forward fix when possible rather than reversing a completed database migration.

For database recovery, verify the pre-upgrade restore point on a separate Neon branch before making changes to production. Account for any application records created after that restore point.

Schema 012 rollback requires particular care because rooms may already reference the Data Lab deck. The rollback procedure refuses to remove the deck structure when existing room records require it.

Destructive migration rollback commands, including `migrate down --allow-data-loss`, must only be evaluated on an independently verified recovery or disposable database branch before any production recovery decision is made.

Restore or deploy a reviewed application release that is compatible with the recovered database schema.

Relevant resources:

- [Render Rollback Documentation](https://render.com/docs/rollbacks)
- [Neon Backup and Restore Documentation](https://neon.com/docs/postgres/backup-restore/branch-restore)
- [Database Documentation](../DATABASE.md)

## Deployment Summary

CodeMafia is deployed as a full-stack multiplayer web application using Render and Neon PostgreSQL. The current production application supports private multiplayer rooms, public matchmaking, automated bots, multiple challenge decks, persistent scoring, match history, text communication, and configurable voice communication.

The deployed application has passed hosted verification covering multiplayer gameplay, challenge deck selection, scoring, reconnection, public matchmaking, automated bots, and responsive browser layouts.

The deployment procedures prioritize secure configuration, server-side validation, database integrity, controlled migrations, and reproducible application releases. Remaining operational improvements are documented separately to support transparent verification and future maintenance.