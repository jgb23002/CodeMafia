"""Run from the repository root: python -m backend.app.db migrate up."""

import argparse
import json

import psycopg

from backend.app.config import Settings
from backend.app.database import Database
from backend.app.db.cleanup import cleanup_completed
from backend.app.db.migrations import current_version, migrate
from backend.app.db.production import (
    UpgradeRefused,
    upgrade_to_008,
    upgrade_to_009,
    upgrade_to_010,
    upgrade_to_011,
    upgrade_to_012,
    verify_neon_target,
)
from backend.app.db.seeds import seed_challenges, seed_deck
from backend.app.decks import DECK_FILES


def main() -> int:
    parser = argparse.ArgumentParser(description="CodeMafia database management")
    commands = parser.add_subparsers(dest="command", required=True)
    migrations = commands.add_parser("migrate")
    migrations.add_argument("direction", choices=["up", "down", "status"])
    migrations.add_argument("--allow-data-loss", action="store_true")
    upgrades = {
        "upgrade-production-008": upgrade_to_008,
        "upgrade-production-009": upgrade_to_009,
        "upgrade-production-010": upgrade_to_010,
        "upgrade-production-011": upgrade_to_011,
        "upgrade-production-012": upgrade_to_012,
    }
    for command in upgrades:
        commands.add_parser(command).add_argument("--neon-host", required=True)
    seed = commands.add_parser("seed")
    seed.add_argument("--development-deck", choices=["escape"])
    commands.add_parser(
        "seed-deck", help="Add an optional challenge deck next to the standard one."
    ).add_argument("deck", choices=sorted(DECK_FILES))
    commands.add_parser("check")
    cleanup = commands.add_parser("cleanup")
    cleanup.add_argument("--older-than-days", type=int, required=True)
    cleanup.add_argument(
        "--apply", action="store_true", help="Delete instead of previewing."
    )
    args = parser.parse_args()
    if (
        args.command == "migrate"
        and args.direction == "down"
        and not args.allow_data_loss
    ):
        parser.error(
            "down drops application data; pass --allow-data-loss only for a disposable database"
        )
    try:
        settings = Settings.from_env()
        database = Database(settings.database_url)
        if args.command == "seed":
            if args.development_deck:
                with database.connect() as connection:
                    if not connection.info.dbname.endswith("_test"):
                        raise ValueError(
                            "The alternate deck requires a disposable _test database."
                        )
            count = seed_challenges(
                database,
                release_file=settings.release_challenges_file,
                alternate_development_deck=args.development_deck == "escape",
            )
            print(json.dumps({"inserted": count}))
        elif args.command == "seed-deck":
            count = seed_deck(database, args.deck)
            print(json.dumps({"deck": args.deck, "inserted": count}))
        elif args.command == "check":
            database.check()
            print(
                json.dumps(
                    {"database": "ok", "schema_version": current_version(database)}
                )
            )
        elif args.command == "cleanup":
            count = cleanup_completed(database, args.older_than_days, apply=args.apply)
            print(json.dumps({"deleted" if args.apply else "eligible": count}))
        elif args.command in upgrades:
            if settings.release_challenges_file is None:
                raise ValueError("Provide the approved private challenge file.")
            try:
                verify_neon_target(database.url, args.neon_host)
            except ValueError as error:
                raise UpgradeRefused(str(error)) from None
            report = upgrades[args.command](
                database,
                settings.release_challenges_file,
                expected_database="codemafia",
            )
            print(json.dumps(report))
        else:
            changed = []
            if args.direction != "status":
                changed = migrate(database, down=args.direction == "down")
            print(
                json.dumps(
                    {"changed": changed, "schema_version": current_version(database)}
                )
            )
    except UpgradeRefused as error:
        parser.exit(1, f"Upgrade refused, nothing was changed: {error}\n")
    except (psycopg.Error, ValueError, RuntimeError):
        # Connection errors can contain credentials. Deliberately omit their text.
        parser.exit(
            1,
            "Database command failed. Verify configuration, availability, schema, and seed consistency.\n",
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
