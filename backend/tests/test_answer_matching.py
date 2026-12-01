"""The answer-matching rule (matching.py) on its own, including all ten real keys."""

import pytest

from backend.app.challenges.matching import answer_matches, canonical_answer
from backend.app.db.seeds import answer_matches as seed_answer_matches
from backend.app.db.seeds import load_challenges


def key(*accepted):
    return {"accepted": list(accepted)}


@pytest.mark.parametrize(
    ("accepted", "submitted"),
    [
        ("HELLO", "hello"),
        ("HELLO", "  Hello \n"),
        ("BLUE", "blue"),
        ("2K7A", "2k7a"),
        ("12", "12.0"),
        ("12", "+12"),
        ("12", "012"),
        ("12", " 12 "),
        ("0", "-0"),
        ("1,2,4", "1, 2, 4"),
        ("1,2,4", " 1 ,2 ,4 "),
        ("1,2,4", "1,2,4.0"),
        ("264", "264.00"),
    ],
)
def test_formatting_differences_still_match(accepted, submitted):
    assert answer_matches(key(accepted), submitted)


@pytest.mark.parametrize(
    ("accepted", "submitted"),
    [
        ("HELLO", "HELL0"),  # zero, not the letter O
        ("12", "12.5"),
        ("12", "1 2"),
        ("12", "twelve"),
        ("1,2,4", "4,2,1"),  # order matters
        ("1,2,4", "1,2"),
        ("1,2,4", "124"),
        ("2K7A", "A7K2"),
        ("42", "4.2"),
        ("16", "1e1"),  # scientific notation is not treated as a number
    ],
)
def test_genuinely_different_answers_do_not_match(accepted, submitted):
    assert not answer_matches(key(accepted), submitted)


def test_any_accepted_answer_can_match():
    assert answer_matches(key("BLUE", "THE BLUE BOX"), "the blue box")


def test_canonical_form_is_stable():
    assert canonical_answer("  Hello   World ") == "hello world"
    assert canonical_answer("2.50") == "2.5"
    assert canonical_answer("1, 2, 4") == "1,2,4"


def test_every_seeded_challenge_accepts_its_key_in_other_formats():
    for challenge in load_challenges():
        for answer in challenge["answer_key"]["accepted"]:
            assert answer_matches(challenge["answer_key"], answer.lower())
            assert answer_matches(challenge["answer_key"], f"  {answer}  ")
            assert seed_answer_matches(challenge["answer_key"], answer.lower())
