"""Guard the one-time upgrade of the hosted database from 006 to 007."""

import hashlib
import os
import re
from pathlib import Path

from psycopg import sql
from psycopg.conninfo import conninfo_to_dict

from backend.app.database import Database
from backend.app.db.migrations import lock_migrations, migrate_in_transaction
from backend.app.db.seeds import load_release_challenges

PRESERVED = ("sessions", "players", "results", "final_scores", "challenges")


def verify_neon_target(database_url: str, expected_host: str) -> None:
    target = conninfo_to_dict(database_url)
    if (
        not re.fullmatch(r"ep-[a-z0-9.-]+\.neon\.tech", expected_host)
        or "-pooler" in expected_host
        or target.get("host") != expected_host
        or target.get("dbname") != "codemafia"
        or target.get("port", "5432") != "5432"
        or target.get("sslmode") not in {"require", "verify-ca", "verify-full"}
        or any(key in target for key in ("hostaddr", "service"))
        or any(os.getenv(key) for key in ("PGHOSTADDR", "PGSERVICE"))
    ):
        raise ValueError(
            "Use the direct TLS connection for the confirmed Neon endpoint."
        )


def _fingerprints(connection) -> dict[str, tuple[int, str]]:
    fingerprints = {}
    for table in PRESERVED:
        digest = hashlib.sha256()
        count = 0
        query = sql.SQL(
            "SELECT (to_jsonb(source) {})::text AS record FROM {} source ORDER BY 1"
        ).format(
            sql.SQL("- 'is_bot'") if table == "players" else sql.SQL(""),
            sql.Identifier(table),
        )
        with connection.cursor(name=f"verify_{table}") as cursor:
            cursor.execute(query)
            for row in cursor:
                digest.update(row["record"].encode())
                digest.update(b"\n")
                count += 1
        fingerprints[table] = (count, digest.hexdigest())
    return fingerprints


def upgrade_to_007(database: Database, puzzle_file: Path, *, expected_database: str):
    expected_puzzles = {row["id"]: row for row in load_release_challenges(puzzle_file)}
    with database.connect() as connection:
        if connection.info.dbname != expected_database:
            raise RuntimeError("Unexpected database.")
        connection.execute("SET LOCAL lock_timeout = '5s'")
        lock_migrations(connection, database.schema)
        connection.execute(
            "LOCK TABLE schema_migrations, sessions, players, results, final_scores, challenges "
            "IN ACCESS EXCLUSIVE MODE"
        )
        clients = connection.execute(
            """SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
               AND backend_type = 'client backend' AND pid != pg_backend_pid() LIMIT 1"""
        ).fetchone()
        if (
            clients
            or connection.execute(
                "SELECT 1 FROM sessions WHERE phase NOT IN ('WAITING', 'GAME_OVER') LIMIT 1"
            ).fetchone()
        ):
            raise RuntimeError("Close other clients and let active games finish first.")

        versions = [
            row["version"]
            for row in connection.execute(
                "SELECT version FROM schema_migrations ORDER BY version"
            )
        ]
        if versions != list(range(1, 7)):
            raise RuntimeError("Expected exactly migrations 001 through 006.")
        puzzles = connection.execute(
            "SELECT id, kind, round, prompt, answer_key FROM challenges"
        ).fetchall()
        if {row["id"]: row for row in puzzles} != expected_puzzles:
            raise RuntimeError(
                "Stored challenges differ from the approved private file."
            )

        before = _fingerprints(connection)
        if migrate_in_transaction(connection) != [7]:
            raise RuntimeError("Expected to apply only migration 007.")
        after = _fingerprints(connection)
        if (
            before != after
            or connection.execute(
                "SELECT 1 FROM players WHERE is_bot IS DISTINCT FROM false LIMIT 1"
            ).fetchone()
        ):
            raise RuntimeError("Existing records changed during the migration.")

    return {
        "schema_version": 7,
        "before": {table: count for table, (count, _) in before.items()},
        "after": {table: count for table, (count, _) in after.items()},
        "private_challenges_unchanged": True,
    }
