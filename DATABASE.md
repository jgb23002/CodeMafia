# PostgreSQL database and challenge content

CodeMafia uses PostgreSQL 16 and psycopg 3. The current schema version is 12.

## Schema

| Table | Purpose and key constraints |
|---|---|
| sessions | UUID PK, unique six-character room code, same-room host, valid phase/round/lifecycle, UTC timestamps, challenge deck FK (migration 012, default `STANDARD`) |
| players | UUID PK, session FK, display name, constrained avatar ID, globally unique private SHA-256 token digest, active flag, computer-controlled seat flag |
| role_assignments | Session/player composite PK, same-room player FK, one of each role per session |
| challenge_decks | Migration 012: seeded deck IDs. `STANDARD` always exists; optional decks are added by `seed-deck` |
| challenges | Stable IDs (CM01–CM10 standard, DL01–DL10 Data Lab), deck FK, coding/escape type, round 1–5, unique deck/round/type, private JSON answer key |
| attempts | UUID PK, same-room author, challenge FK, private answer, correctness, timestamp |
| challenge_completions | Unique session/challenge pair prevents double-counted progress; same-room solver |
| votes | Unique session/round/voter, same-room voter and target, no self-votes; a null target is an abstention (migration 008) |
| chat_messages | Room-scoped plain text, 1–300 characters, unique client ID per human or bot sender, immutable saved sender details, and system messages with no sender |
| discussion_ready | Migration 008: one Skip Discussion confirmation per session, round and player |
| results | One result/session, winner, reason, solved count, rounds played, completion timestamp |
| final_scores | One persisted score per completed match and player, same-room foreign key and legacy backfill (migration 004) |
| sabotage_actions, round_outcomes | Persist one action or resolution per round. Migration 010 records the actual number of seconds taken when a time sabotage applies. |
| role_ability_uses | Migration 010. One support or investigation ability per seat and match. Same-room author and target foreign keys, a retry key and a private investigation result. |
| challenge_timers | Migration 002: one shared challenge deadline per session/round, shortened by wrong answers |
| matchmaking_requests | Consumed public-search token hashes, optional seat FK, prevents duplicate allocation even after a seat is removed |
| voice_reports | Room-scoped voice and text moderation reports, with channel, saved names and timestamp |
| schema_migrations | Applied migration versions, SHA-256 checksums and timestamps |

`backend/migrations/001_initial.up.sql` is the executable schema. Its down file
reverses it. A deferred composite FK resolves the session/host insertion cycle
and enforces host membership at commit. Roles, votes and attempts enforce room
membership using composite FKs. All application queries are parameterized.

## Setup, migration and repeatable seeds

Set CODEMAFIA_DATABASE_URL in the ignored root `.env` or process environment.
See `.env.example`; supply real passwords through your own environment/secret store.
Use the [local quickstart](README.md#run-locally) to install dependencies and
create a development database. These are the database administration commands.

```sh
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
.venv/bin/python -m backend.app.db check
.venv/bin/python -m backend.app.db migrate status
```

Migration transactions use an advisory lock. Applied checksums cannot silently
change. New schema changes require a new numbered migration. Startup checks the
expected version; it never applies migrations automatically.
Migration 007 adds `players.is_bot`. Existing player rows default to human,
and existing sessions, scores and challenge records are preserved.
Migration 008 adds the chat and discussion tables and allows a null vote target. It
rewrites no existing rows. Chat is deleted with its match by the retention command.
Rolling 008 back deletes chat, readiness and abstentions.
Migration 009 adds `players.avatar_id`. Existing players default to `orbit`.
The avatar ID is independent of role assignment and authentication. Rolling
back 009 would discard avatar choices.

Migration 010 adds the role-ability ledger and the sabotage amount. Historical
sabotage rows keep their existing values, and the new amount is null until a
time sabotage takes effect under schema 010. Historical roles, scores, and
saved matches retain their original state. A steady-state ability request
updates the deadline and ledger in the same transaction that locks the room.
Migration 011 snapshots existing chat authors and report participants, then
allows chat and reports to survive individual waiting-seat departures. System
messages have no player ID. Reports remain private and follow room retention.
Rollback to 010 stops if it would lose system messages, text reports, or
records about a departed seat.
Migration 012 adds challenge decks. Every existing challenge and room becomes part
of the `STANDARD` deck, and nothing else changes. Rollback to 011 stops if any room
played another deck. It removes unplayed optional-deck challenges, which `seed-deck`
can add again.
Use the [guarded upgrade](docs/DEPLOYMENT.md#upgrade-the-existing-render-services)
for hosted databases.

`backend/data/challenges.json` is the public development fixture containing ten
deterministic questions: five coding and five escape, one pair per round. Keys
are objects with an `accepted` array. Checking normalizes spacing, case, numeric
formats and comma-separated lists without executing code. Seeding twice inserts zero new
rows on the second run; changed existing definitions require a reviewed migration.
`public_challenges()` selects only id/kind/round/prompt, excluding the answer key.
The frontend does not import the seed file and public OpenAPI does not expose it.
Production uses a private challenge file of the same shape. Startup verifies that the database matches it. [Private seed setup](docs/DEPLOYMENT.md)

### Challenge decks

A room plays one deck of ten challenges, chosen by the host when creating a private
room. Public matches and rooms without a choice play `STANDARD`, which is the
development set locally and the private release set in production.

`python -m backend.app.db seed-deck DATA_LAB` adds Gabriella's Data Lab deck
(`backend/data/challenges-gabriella.json`, DL01–DL10) next to the standard deck, on
any database. It uses the numeric and multiple-choice formats, which live inside
`answer_key` (see [API.md](API.md#challenge-formats-and-the-proposed-shared-tries-rule-gabriella-dec-2026)).
Seeding is repeatable and never overwrites a changed row. Until a deck is seeded,
hosts cannot choose it. Its answers are in this public repository, so it is never
part of the private release set. Production startup accepts it only when its rows
match the reviewed file exactly.

Against a fresh, migrated local database ending in `_test`, run
`python -m backend.app.db seed --development-deck escape` to use the escape-themed
alternate as the `STANDARD` deck. It reuses the standard IDs, so keep it in a separate
database so saved history still refers to its original puzzles. Use the approved
private file in production.
[Optional-format QA](docs/QA_CHECKLIST.md#optional-challenge-formats-and-shared-tries)

## Transactions and persistence

`PostgresRepository` opens a fresh connection at READ COMMITTED per operation.
Create inserts room+host in one transaction. Join/start lock the same session
row with FOR UPDATE before reading members or changing phase. Lobby reads hold
FOR SHARE until their safe snapshot is built. The adapter commits before a
successful response and rolls back failed statements, domain failures and commit
failures. Named uniqueness violations for room codes, player IDs or token
digests are retryable after rollback. Other SQL failures remain safe persistence
errors. The service does not replay a registration after an uncertain commit.

`MatchRepository.record_result()` locks the active session and atomically stores
its result plus GAME_OVER state. Duplicate finalization cannot overwrite history.
Every result insert also persists scores through the same database trigger. Migration
004 backfills existing results. The authenticated results endpoint reads the stored
scores. Migration 005 updates wording on existing development prompts only.

Migration 006 adds room mode, a public countdown, waiting-seat presence and
readiness, a waiting-room index, and the two tables above. Existing sessions
receive `PRIVATE`, and existing results, scores, credentials and puzzles stay
intact. Matchmaking takes a transaction-scoped PostgreSQL advisory lock before
locking any room, including when creating the first waiting room. The same
game-start transaction assigns roles in both modes. Empty public waiting rooms
are removed on demand and consumed request digests remain as retry tombstones.
No audio or ICE payloads are stored. Removing a completed match cascades to
its reports. Review reports before applying the existing retention command.

## Completed-session retention

Back up before applying changes. The administrator command previews by default.
It deletes only terminal matches with a stored result completed more than the
specified number of days ago. Waiting and active sessions remain. The deleted
sessions' results, scores, roles, votes and attempts are removed through foreign keys.

```sh
.venv/bin/python -m backend.app.db cleanup --older-than-days 30
.venv/bin/python -m backend.app.db cleanup --older-than-days 30 --apply
```

## Real database tests

```sh
export CODEMAFIA_TEST_DATABASE_URL=postgresql://localhost:5432/codemafia_test
.venv/bin/python -m pytest backend/tests -m postgres -q
```

Tests require a disposable database ending in `_test`, create isolated random
schemas, and drop only those schemas. They cover migrations/rollback, immutable
seeds, schema constraints, separate-process capacity, simultaneous starts,
join/start races, shared locks, partial-write and deferred-commit failures,
private DTOs, application health/CORS/errors, and durable result read/write.
No database URL means explicit skips; CI supplies the URL and runs the real suite.

## Rollback on a disposable database

The down command reverts only the latest applied migration and can drop data.
For a full local reset, create a fresh disposable database and run the setup
commands above. To exercise one rollback and reapply it on a disposable database:

```sh
.venv/bin/python -m backend.app.db migrate down --allow-data-loss
.venv/bin/python -m backend.app.db migrate up
.venv/bin/python -m backend.app.db seed
```

Back up real databases and review an additive migration or restore plan before
making a production schema change.
