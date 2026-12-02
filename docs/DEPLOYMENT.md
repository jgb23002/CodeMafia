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
   `/health` and verify HTTP 200 with `database: "ok"` and `schema_version: 5`.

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

## Public release checklist

- [ ] Verify TLS, readiness, and monitoring. Check production logs for credentials and answer keys.
- [ ] Review ingress request limits, database access, backup and restore, and retention before public exposure.
- [ ] Confirm the policy for room and token expiry. The app currently has no automatic expiry.
- [ ] Record hosted browser, reconnect, privacy and restart results using the [QA checklist](QA_CHECKLIST.md).

For rollback, restore a reviewed application release with a compatible schema.
Review a database restore plan before undoing a production migration. The
[database guide](../DATABASE.md) covers retention and disposable rollback checks.
