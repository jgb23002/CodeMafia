"""Gabriella's challenge formats and the PROPOSED shared-tries rule, against the in-memory fake.

Covers: multiple-choice and number answers, wrong-format answers (refused, no try, no
penalty), the allow-listed display fields, revealing the explanation only once a challenge
can't be answered, HIDE_CLUE hiding the clues, bots, the TEAM_SHARED try rule, and that
the team's default rule (PER_PLAYER) and plain text challenges behave exactly as before.
"""

from datetime import UTC, datetime, timedelta

import pytest

from backend.app.challenges.formats import validate_format
from backend.app.challenges.repository import ChallengeRecord
from backend.app.challenges.service import (
    MAX_ATTEMPTS,
    PER_PLAYER,
    TEAM_SHARED,
    WRONG_ANSWER_PENALTY_SECONDS,
    ChallengeService,
)
from backend.app.config import Settings
from backend.app.db.seeds import ESCAPE_DECK, SEED_FILE, load_challenges
from backend.app.decks import DATA_LAB, DECK_FILES, STANDARD
from backend.app.sessions.repository import Phase
from backend.app.sessions.service import SessionError, SessionService
from backend.tests.challenge_fakes import FakeChallengeRepository

DECK = {row["id"]: row for row in load_challenges(DECK_FILES[DATA_LAB])}
RIGHT = {cid: row["answer_key"]["accepted"][0] for cid, row in DECK.items()}


class Clock:
    def __init__(self):
        self.now = datetime(2026, 12, 9, 18, 0, tzinfo=UTC)

    def __call__(self):
        return self.now


def bearer(registration):
    return "Bearer " + registration.player_token


def deck_repository() -> FakeChallengeRepository:
    """Holds the STANDARD deck and Gabriella's Data Lab deck side by side."""
    repository = FakeChallengeRepository()
    assert {cid: repository.challenges[cid] for cid in DECK} == {
        cid: ChallengeRecord(
            cid, row["kind"], row["round"], row["prompt"], row["answer_key"], DATA_LAB
        )
        for cid, row in DECK.items()
    }
    return repository


def start_game(repository, deck=DATA_LAB):
    sessions = SessionService(repository)
    host = sessions.create("Jiya", challenge_deck=deck)
    players = [host] + [
        sessions.join(host.room_code, name)
        for name in ("Priyanshi", "Gabriella", "Michael")
    ]
    sessions.start(host.room_code, bearer(host))
    repository.set_phase(host.room_code, Phase.CHALLENGE, 1)
    return host.room_code, [bearer(p) for p in players]


@pytest.fixture
def repository():
    return deck_repository()


@pytest.fixture
def clock():
    return Clock()


def service(repository, clock, rule=PER_PLAYER):
    return ChallengeService(repository, clock=clock, try_rule=rule)


def error_of(call, *args):
    with pytest.raises(SessionError) as error:
        call(*args)
    return error.value.status, error.value.code


def card(board, cid):
    return next(c for c in board["challenges"] if c["challenge_id"] == cid)


# ---- the deck itself -------------------------------------------------------


def test_the_challenge_deck_has_its_own_ids_and_the_standard_rounds_and_kinds():
    development = load_challenges(SEED_FILE)
    assert sorted((row["round"], row["kind"]) for row in DECK.values()) == sorted(
        (row["round"], row["kind"]) for row in development
    )
    # Distinct IDs, so the deck can be stored next to the standard one (migration 012).
    assert set(DECK) == {f"DL{n:02}" for n in range(1, 11)}
    assert not set(DECK) & {row["id"] for row in development}
    for deck in (SEED_FILE, ESCAPE_DECK, DECK_FILES[DATA_LAB]):
        assert (
            len(load_challenges(deck)) == 10
        )  # every deck still passes the team's checks
    for row in DECK.values():
        key = row["answer_key"]
        assert key["answer_type"] in ("NUMBER", "CHOICE")
        if key["answer_type"] == "CHOICE":
            assert key["accepted"][0] in [o["id"] for o in key["options"]]
        assert key["title"] and key["hint"] and key["explanation"]


@pytest.mark.parametrize(
    "answer_key",
    [
        {
            "accepted": ["E"],
            "answer_type": "CHOICE",
            "options": [{"id": "A", "text": "x"}],
        },
        {"accepted": ["six"], "answer_type": "NUMBER"},
        {
            "accepted": ["A"],
            "answer_type": "TEXT",
            "options": [{"id": "A", "text": "x"}],
        },
        {"accepted": ["1"], "answer_type": "DECIMAL"},
        {"accepted": ["1"], "secret_notes": "not allowed"},
    ],
)
def test_inconsistent_formats_are_refused_when_seeding(answer_key):
    with pytest.raises(ValueError):
        validate_format(answer_key)


# ---- the board ----------------------------------------------------------------


def test_board_shows_display_fields_but_never_the_answer_while_open(repository, clock):
    code, tokens = start_game(repository)
    board = service(repository, clock).board(code, tokens[0])
    coding, escape = card(board, "DL01"), card(board, "DL02")
    assert board["try_rule"] == PER_PLAYER
    assert coding["answer_type"] == "NUMBER" and coding["code"] and coding["title"]
    assert escape["answer_type"] == "CHOICE"
    assert [o["id"] for o in escape["options"]] == ["A", "B", "C", "D"]
    for c in (coding, escape):
        assert c["status"] == "OPEN"
        assert c["explanation"] is None and c["correct_answer"] is None
        assert "answer_key" not in c and "accepted" not in c
    assert "accepted" not in str(board)


def test_solving_reveals_the_explanation_and_answer_for_that_card_only(
    repository, clock
):
    code, tokens = start_game(repository)
    challenges = service(repository, clock)
    challenges.answer(code, tokens[0], "DL01", "6")
    board = challenges.board(code, tokens[1])
    assert card(board, "DL01")["status"] == "SOLVED"
    assert card(board, "DL01")["correct_answer"] == "6"
    assert (
        card(board, "DL01")["explanation"] == DECK["DL01"]["answer_key"]["explanation"]
    )
    assert card(board, "DL02")["correct_answer"] is None


def test_hidden_clue_hides_the_escape_puzzles_background_and_hint(repository, clock):
    code, tokens = start_game(repository)
    session_id = repository.rooms[code].session_id
    repository.hidden_clues[(session_id, 1)] = clock.now + timedelta(seconds=30)
    escape = card(service(repository, clock).board(code, tokens[0]), "DL02")
    assert escape["hint"] is None and escape["background"] is None
    assert escape["options"]  # still answerable
    assert escape["prompt"] != DECK["DL02"]["prompt"]


def test_display_fields_are_withheld_outside_the_challenge_phase(repository, clock):
    code, tokens = start_game(repository)
    repository.set_phase(code, Phase.DISCUSSION, 1)
    escape = card(service(repository, clock).board(code, tokens[0]), "DL02")
    assert escape["answer_type"] == "CHOICE"
    assert "options" not in escape and "explanation" not in escape


# ---- answering ---------------------------------------------------------------


def test_numbers_compare_by_value_and_letters_ignore_capitals(repository, clock):
    code, tokens = start_game(repository)
    challenges = service(repository, clock)
    assert challenges.answer(code, tokens[0], "DL01", " 6.0 ")["correct"] is True
    assert challenges.answer(code, tokens[1], "DL02", "b")["correct"] is True


@pytest.mark.parametrize(
    ("cid", "answer"),
    [("DL01", "six"), ("DL01", "6 lines"), ("DL02", "E"), ("DL02", "SimpleImputer")],
)
def test_a_wrong_format_is_refused_without_using_a_try_or_costing_time(
    repository, clock, cid, answer
):
    code, tokens = start_game(repository)
    challenges = service(repository, clock)
    before = challenges.board(code, tokens[0])["deadline"]
    assert error_of(challenges.answer, code, tokens[0], cid, answer) == (
        422,
        "INVALID_ANSWER",
    )
    assert repository.attempts == []
    after = challenges.board(code, tokens[0])
    assert after["deadline"] == before
    assert card(after, cid)["attempts_left"] == MAX_ATTEMPTS


def test_a_bot_guess_in_the_wrong_format_is_just_a_wrong_answer(repository, clock):
    code, tokens = start_game(repository)
    challenges = service(repository, clock)
    challenges.board(code, tokens[0])  # starts the timer
    room = repository.rooms[code]
    player = next(
        iter(p for p in repository.players.values() if p.session_id == room.session_id)
    )
    with repository.transaction() as tx:
        tx.get_room(code, lock="exclusive")
        result = challenges.answer_locked(
            tx,
            room,
            player.player_id,
            True,
            "DL02",
            "Computer guess 0123",
            1,
            at=clock.now,
            bot=True,
        )
    assert result["correct"] is False
    assert result["penalty_seconds"] == WRONG_ANSWER_PENALTY_SECONDS


def test_the_default_rule_is_the_teams(repository, clock):
    code, tokens = start_game(repository)
    challenges = service(repository, clock)
    for _ in range(MAX_ATTEMPTS):
        challenges.answer(code, tokens[0], "DL01", "5")
    assert error_of(challenges.answer, code, tokens[0], "DL01", "5") == (
        409,
        "ATTEMPT_LIMIT",
    )
    challenges.answer(code, tokens[1], "DL01", "6")
    assert error_of(challenges.answer, code, tokens[2], "DL01", "6") == (
        409,
        "CHALLENGE_RESOLVED",
    )


def test_plain_text_challenges_are_unchanged():
    repository, clock = FakeChallengeRepository(), Clock()
    code, tokens = start_game(repository, STANDARD)
    board = service(repository, clock).board(code, tokens[0])
    for c in board["challenges"]:
        assert (
            c["answer_type"] == "TEXT"
            and c["options"] is None
            and c["tries_left"] is None
        )
    assert (
        service(repository, clock).answer(code, tokens[0], "CM01", "12.0")["correct"]
        is True
    )


# ---- PROPOSED: TEAM_SHARED try rule (off by default) --------------------------


def test_shared_rule_gives_each_player_one_try(repository, clock):
    code, tokens = start_game(repository)
    challenges = service(repository, clock, TEAM_SHARED)
    result = challenges.answer(code, tokens[0], "DL01", "5")
    assert (result["correct"], result["tries_left"], result["attempts_left"]) == (
        False,
        2,
        0,
    )
    assert error_of(challenges.answer, code, tokens[0], "DL01", "6") == (
        409,
        "ALREADY_TRIED",
    )
    mine = card(challenges.board(code, tokens[0]), "DL01")
    assert (mine["attempts_left"], mine["you_tried"], mine["tries_left"]) == (
        0,
        True,
        2,
    )
    assert card(challenges.board(code, tokens[1]), "DL01")["attempts_left"] == 1


def test_shared_rule_closes_multiple_choice_after_two_team_tries(repository, clock):
    code, tokens = start_game(repository)
    challenges = service(repository, clock, TEAM_SHARED)
    challenges.answer(code, tokens[0], "DL02", "A")
    challenges.answer(code, tokens[1], "DL02", "C")
    assert error_of(challenges.answer, code, tokens[2], "DL02", "B") == (
        409,
        "ATTEMPT_LIMIT",
    )
    escape = card(challenges.board(code, tokens[3]), "DL02")
    assert (escape["status"], escape["tries_left"], escape["correct_answer"]) == (
        "CLOSED",
        0,
        "B",
    )
    assert escape["explanation"]


def test_shared_rule_allows_three_team_tries_on_numbers(repository, clock):
    code, tokens = start_game(repository)
    challenges = service(repository, clock, TEAM_SHARED)
    for token in tokens[:3]:
        challenges.answer(code, token, "DL01", "5")
    assert card(challenges.board(code, tokens[3]), "DL01")["status"] == "CLOSED"


def test_shared_rule_confirms_an_already_solved_answer_but_never_counts_it(
    repository, clock
):
    code, tokens = start_game(repository)
    challenges = service(repository, clock, TEAM_SHARED)
    challenges.answer(code, tokens[0], "DL01", "6")
    again = challenges.answer(code, tokens[1], "DL01", "6.0")
    assert (again["correct"], again["already_solved"], again["solved_count"]) == (
        True,
        True,
        1,
    )
    assert again["penalty_seconds"] == 0
    session_id = repository.rooms[code].session_id
    assert list(repository.completions[session_id]) == ["DL01"]
    assert error_of(challenges.answer, code, tokens[2], "DL01", "5") == (
        409,
        "CHALLENGE_RESOLVED",
    )


def test_try_rule_setting_is_validated(monkeypatch):
    with pytest.raises(ValueError):
        ChallengeService(FakeChallengeRepository(), try_rule="UNLIMITED")
    monkeypatch.setenv("CODEMAFIA_DATABASE_URL", "postgresql://example/db")
    monkeypatch.setenv("CODEMAFIA_CHALLENGE_TRY_RULE", "team_shared")
    assert Settings.from_env().challenge_try_rule == TEAM_SHARED
    monkeypatch.delenv("CODEMAFIA_CHALLENGE_TRY_RULE")
    assert Settings.from_env().challenge_try_rule == PER_PLAYER
    monkeypatch.setenv("CODEMAFIA_CHALLENGE_TRY_RULE", "unlimited")
    with pytest.raises(ValueError):
        Settings.from_env()
