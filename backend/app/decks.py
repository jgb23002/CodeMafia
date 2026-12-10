"""Challenge decks a room can play. Each deck holds ten challenges: one coding and one
escape challenge for each of the five rounds.

STANDARD is the original deck (CM01–CM10, or the private release set in production) and
the default for every room, including all public matches. Other decks are optional and
only playable once seeded with ``python -m backend.app.db seed-deck <DECK>``.
"""

from pathlib import Path

STANDARD = "STANDARD"
DATA_LAB = "DATA_LAB"

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

# Seed files for the optional decks. Their answers are in this public repository, so these
# decks are offered for private rooms only; public matchmaking always plays STANDARD.
DECK_FILES = {DATA_LAB: DATA_DIR / "challenges-gabriella.json"}

DECK_DETAILS = {
    STANDARD: (
        "Classic",
        "The original CodeMafia challenges: short coding questions and escape clues.",
    ),
    DATA_LAB: (
        "Data Lab",
        "Multiple-choice and number puzzles about data science, code and logic, by Gabriella.",
    ),
}

DECK_IDS = tuple(DECK_DETAILS)


def deck_name(deck: str) -> str:
    return DECK_DETAILS[deck][0]
