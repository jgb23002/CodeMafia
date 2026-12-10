"""Verified additive upgrades of the hosted database."""

import hashlib
import os
import re
from pathlib import Path

from psycopg import sql
from psycopg.conninfo import conninfo_to_dict

from backend.app.database import Database
from backend.app.db.migrations import lock_migrations, migrate_in_transaction
from backend.app.db.seeds import load_release_challenges

PRESERVED = (
    "sessions",
    "players",
    "role_assignments",
    "votes",
    "challenge_completions",
    "results",
    "final_scores",
    "challenges",
)
ROLE_UPGRADE_PRESERVED = (
    "attempts",
    "challenge_timers",
    "sabotage_actions",
    "round_outcomes",
    "matchmaking_requests",
    "voice_reports",
)


class UpgradeRefused(RuntimeError):
    """A safeguard stopped the upgrade. Messages never contain connection details."""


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


def _fingerprints(
    connection, tables: tuple[str, ...], new_columns: dict[str, tuple[str, ...]]
) -> dict[str, tuple[int, str]]:
    fingerprints = {}
    for table in tables:
        digest = hashlib.sha256()
        count = 0
        query = sql.SQL(
            "SELECT (to_jsonb(source) {})::text AS record FROM {} source ORDER BY 1"
        ).format(
            sql.SQL("- {}::text[]").format(sql.Literal(list(new_columns[table])))
            if table in new_columns
            else sql.SQL(""),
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


def upgrade_to_008(database: Database, puzzle_file: Path, *, expected_database: str):
    return _guarded_upgrade(database, puzzle_file, expected_database, 8)


def upgrade_to_009(database: Database, puzzle_file: Path, *, expected_database: str):
    return _guarded_upgrade(database, puzzle_file, expected_database, 9)


def upgrade_to_010(database: Database, puzzle_file: Path, *, expected_database: str):
    return _guarded_upgrade(database, puzzle_file, expected_database, 10)


def upgrade_to_011(database: Database, puzzle_file: Path, *, expected_database: str):
    return _guarded_upgrade(database, puzzle_file, expected_database, 11)


def upgrade_to_012(database: Database, puzzle_file: Path, *, expected_database: str):
    return _guarded_upgrade(database, puzzle_file, expected_database, 12)


def _guarded_upgrade(
    database: Database, puzzle_file: Path, expected_database: str, target: int
):
    expected_puzzles = {row["id"]: row for row in load_release_challenges(puzzle_file)}
    with database.connect() as connection:
        if connection.info.dbname != expected_database:
            raise UpgradeRefused("Unexpected database.")
        connection.execute("SET LOCAL lock_timeout = '5s'")
        lock_migrations(connection, database.schema)
        tables = PRESERVED + ROLE_UPGRADE_PRESERVED if target >= 10 else PRESERVED
        connection.execute(
            f"LOCK TABLE schema_migrations, {', '.join(tables)} IN ACCESS EXCLUSIVE MODE"
        )
        if connection.execute(
            """SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
               AND backend_type = 'client backend' AND pid != pg_backend_pid() LIMIT 1"""
        ).fetchone():
            raise UpgradeRefused(
                "Close other clients first: suspend the API and close the Neon SQL editor."
            )
        # Matches advance only while someone polls, so an abandoned one never finishes.
        # It is preserved as it is and must not block the upgrade forever.
        if connection.execute(
            """SELECT 1 FROM sessions s WHERE phase NOT IN ('WAITING', 'GAME_OVER')
               AND greatest(s.started_at, s.phase_started_at,
                            (SELECT max(last_seen_at) FROM players WHERE session_id = s.id))
                   > clock_timestamp() - interval '15 minutes' LIMIT 1"""
        ).fetchone():
            raise UpgradeRefused(
                "Let active games finish first, or wait 15 minutes after the last activity."
            )

        versions = [
            row["version"]
            for row in connection.execute(
                "SELECT version FROM schema_migrations ORDER BY version"
            )
        ]
        start = max(versions, default=0)
        if start not in range(7, target) or versions != list(range(1, start + 1)):
            expected = {
                8: "007",
                9: "007 or 008",
                10: "007, 008 or 009",
                11: "007, 008, 009 or 010",
                12: "007, 008, 009, 010 or 011",
            }[target]
            raise UpgradeRefused(f"Expected exactly migrations 001 through {expected}.")
        if start >= 8:
            connection.execute(
                "LOCK TABLE chat_messages, discussion_ready IN ACCESS EXCLUSIVE MODE"
            )
            tables += ("chat_messages", "discussion_ready")
        if start >= 10:
            connection.execute("LOCK TABLE role_ability_uses IN ACCESS EXCLUSIVE MODE")
            tables += ("role_ability_uses",)
        # From schema 012, optional decks sit next to the private STANDARD set.
        puzzles = connection.execute(
            "SELECT id, kind, round, prompt, answer_key FROM challenges"
            + (" WHERE deck = 'STANDARD'" if start >= 12 else "")
        ).fetchall()
        if {row["id"]: row for row in puzzles} != expected_puzzles:
            raise UpgradeRefused(
                "Stored challenges differ from the approved private file."
            )

        new_columns = {}
        if start < 9 <= target:
            new_columns["players"] = ("avatar_id",)
        if start < 10 <= target:
            new_columns["sabotage_actions"] = ("time_removed_seconds",)
        if start < 11 <= target:
            new_columns["chat_messages"] = (
                "sender_name",
                "sender_avatar",
                "sender_is_bot",
            )
            new_columns["voice_reports"] = ("channel", "reporter_name", "reported_name")
        if start < 12 <= target:
            new_columns["challenges"] = ("deck",)
            new_columns["sessions"] = ("challenge_deck",)
        before = _fingerprints(connection, tables, new_columns)
        if migrate_in_transaction(connection, target=target) != list(
            range(start + 1, target + 1)
        ):
            raise UpgradeRefused("Unexpected migration sequence.")
        after = _fingerprints(connection, tables, new_columns)
        if before != after:
            raise UpgradeRefused("Existing records changed during the migration.")
        if (
            start < 9 <= target
            and connection.execute(
                "SELECT 1 FROM players WHERE avatar_id IS DISTINCT FROM 'orbit' LIMIT 1"
            ).fetchone()
        ):
            raise UpgradeRefused("Existing players did not receive the default avatar.")

    return {
        "schema_version": target,
        "before": {table: count for table, (count, _) in before.items()},
        "after": {table: count for table, (count, _) in after.items()},
        "private_challenges_unchanged": True,
    }
