"""Immutable, repeatable challenge definitions. Answer keys stay server-side."""

import json
from pathlib import Path

from psycopg.types.json import Jsonb

from backend.app.database import Database
from backend.app.decks import DECK_FILES, STANDARD

SEED_FILE = Path(__file__).resolve().parents[2] / "data" / "challenges.json"
# Alternate STANDARD deck under the same IDs, for disposable _test databases only.
ESCAPE_DECK = SEED_FILE.with_name("challenges-escape.json")


def load_challenges(path: Path = SEED_FILE) -> list[dict]:
    document = json.loads(path.read_text())
    if document.get("schema_version") != 1:
        raise ValueError("Unsupported challenge seed format.")
    challenges = document["challenges"]
    expected_pairs = {
        (round_number, kind)
        for round_number in range(1, 6)
        for kind in ("CODING", "ESCAPE")
    }
    if len(challenges) != 10 or len({row["id"] for row in challenges}) != 10:
        raise ValueError("Expected ten uniquely identified challenges.")
    if {(row["round"], row["kind"]) for row in challenges} != expected_pairs:
        raise ValueError("Expected one coding and one escape challenge per round.")
    for row in challenges:
        if set(row) != {"id", "kind", "round", "prompt", "answer_key"}:
            raise ValueError("Unexpected challenge fields.")
        answers = row["answer_key"].get("accepted")
        if not row["prompt"].strip() or not isinstance(answers, list) or not answers:
            raise ValueError("Every challenge needs a prompt and accepted answers.")
        if any(
            not isinstance(answer, str) or not answer or answer != answer.strip()
            for answer in answers
        ):
            raise ValueError("Answers must be nonempty normalized strings.")
        # Optional answer formats (Gabriella's challenge section). Imported here: the
        # challenges package imports this module at load time.
        from backend.app.challenges.formats import validate_format

        validate_format(row["answer_key"])
    return challenges


def answer_matches(answer_key: dict, submitted: str) -> bool:
    """Same rule the challenge engine uses; see backend/app/challenges/matching.py."""
    # Imported here: the challenges package imports this module at load time.
    from backend.app.challenges.matching import answer_matches as matches

    return matches(answer_key, submitted)


def load_release_challenges(path: Path) -> list[dict]:
    from backend.app.challenges.matching import canonical_answer

    try:
        release = load_challenges(path)
        development = {row["id"]: row for row in load_challenges()}
        if {row["id"] for row in release} != set(development):
            raise ValueError("Release challenge IDs must match the development set.")
        for row in release:
            fixture = development[row["id"]]
            public_answers = {
                canonical_answer(value) for value in fixture["answer_key"]["accepted"]
            }
            release_answers = {
                canonical_answer(value) for value in row["answer_key"]["accepted"]
            }
            if (
                row["round"] != fixture["round"]
                or row["kind"] != fixture["kind"]
                or row["prompt"] == fixture["prompt"]
                or public_answers & release_answers
            ):
                raise ValueError("Release content must be fresh for each challenge.")
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        # Never pass file paths, file contents, or parser details to startup logs.
        raise RuntimeError("The private release challenge file is invalid.") from None
    return release


def check_release_challenges(database: Database, path: Path) -> None:
    """Production startup: STANDARD must be the private release set, and every other
    seeded deck must match its reviewed seed file exactly."""
    expected = {
        row["id"]: {**row, "deck": STANDARD} for row in load_release_challenges(path)
    }
    with database.connect() as connection:
        if (
            connection.execute(
                "SELECT to_regclass('challenge_decks') AS decks"
            ).fetchone()["decks"]
            is None
        ):
            # Before schema 012 (during a guarded upgrade) every challenge is STANDARD.
            rows = connection.execute(
                "SELECT id, kind, round, prompt, answer_key, 'STANDARD' AS deck FROM challenges"
            ).fetchall()
            if {row["id"]: row for row in rows} != expected:
                raise RuntimeError(
                    "Seed the approved private release set before starting."
                )
            return
        decks = {
            row["id"] for row in connection.execute("SELECT id FROM challenge_decks")
        }
        if STANDARD not in decks or decks - {STANDARD} - set(DECK_FILES):
            raise RuntimeError("Unknown challenge deck in the database.")
        for deck in decks - {STANDARD}:
            expected |= {
                row["id"]: {**row, "deck": deck}
                for row in load_challenges(DECK_FILES[deck])
            }
        rows = connection.execute(
            "SELECT id, kind, round, prompt, answer_key, deck FROM challenges"
        ).fetchall()
        if {row["id"]: row for row in rows} != expected:
            raise RuntimeError("Seed the approved private release set before starting.")


def seed_challenges(
    database: Database,
    *,
    release_file: Path | None = None,
    alternate_development_deck: bool = False,
) -> int:
    """Seed the STANDARD deck: the private release set, the public development set, or
    (disposable _test databases only) the escape-themed alternate."""
    if release_file and alternate_development_deck:
        raise ValueError("A development deck cannot be used for a release database.")
    inserted = 0
    challenges = (
        load_release_challenges(release_file)
        if release_file
        else load_challenges(ESCAPE_DECK if alternate_development_deck else SEED_FILE)
    )
    with database.connect() as connection:
        for challenge in challenges:
            row = connection.execute(
                """INSERT INTO challenges (id, kind, round, prompt, answer_key)
                   VALUES (%s, %s, %s, %s, %s) ON CONFLICT (id) DO NOTHING RETURNING id""",
                (
                    challenge["id"],
                    challenge["kind"],
                    challenge["round"],
                    challenge["prompt"],
                    Jsonb(challenge["answer_key"]),
                ),
            ).fetchone()
            if row:
                inserted += 1
            else:
                existing = connection.execute(
                    "SELECT id, kind, round, prompt, answer_key FROM challenges WHERE id = %s",
                    (challenge["id"],),
                ).fetchone()
                if existing != challenge:
                    raise RuntimeError(
                        "Existing challenges differ from the immutable seed. Add a migration instead."
                    )
    return inserted


def seed_deck(database: Database, deck: str) -> int:
    """Add an optional deck (for example DATA_LAB) next to STANDARD. Repeatable: rows
    that already exist must match the seed file exactly, and nothing is overwritten."""
    if deck not in DECK_FILES:
        raise ValueError("Unknown challenge deck.")
    challenges = load_challenges(DECK_FILES[deck])
    inserted = 0
    with database.connect() as connection:
        connection.execute(
            "INSERT INTO challenge_decks (id) VALUES (%s) ON CONFLICT DO NOTHING",
            (deck,),
        )
        for challenge in challenges:
            expected = {**challenge, "deck": deck}
            row = connection.execute(
                """INSERT INTO challenges (id, kind, round, prompt, answer_key, deck)
                   VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING RETURNING id""",
                (
                    challenge["id"],
                    challenge["kind"],
                    challenge["round"],
                    challenge["prompt"],
                    Jsonb(challenge["answer_key"]),
                    deck,
                ),
            ).fetchone()
            if row:
                inserted += 1
            elif (
                connection.execute(
                    """SELECT id, kind, round, prompt, answer_key, deck FROM challenges
                       WHERE id = %s""",
                    (challenge["id"],),
                ).fetchone()
                != expected
            ):
                raise RuntimeError(
                    "Existing challenges differ from the immutable seed. Add a migration instead."
                )
    return inserted


def public_challenges(database: Database, deck: str = STANDARD) -> list[dict]:
    with database.connect() as connection:
        return connection.execute(
            """SELECT id, kind, round, prompt FROM challenges WHERE deck = %s
               ORDER BY round, kind""",
            (deck,),
        ).fetchall()
