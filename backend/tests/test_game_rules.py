"""Parameterized rules tests for the team's round engine (backend/app/game).

Pure tables for vote resolution and win priority run everywhere. The service
tables reuse the real-PostgreSQL fixture from test_game_engine and skip without
CODEMAFIA_TEST_DATABASE_URL. No engine behaviour is changed here.
"""

import pytest

from backend.app.game.rules import elimination_threshold, resolve_votes
from backend.app.matches import (
    MatchOutcome,
    MatchRepository,
    Winner,
    WinReason,
    evaluate_winner,
)
from backend.app.results import ResultsService
from backend.app.sessions.postgres import PostgresRepository
from backend.tests import test_game_engine as engine_tests
from backend.tests.test_game_engine import bearer, error_of, to_phase

FOUR = {"a", "b", "c", "d"}
THREE = {"a", "b", "c"}
TWO = {"a", "b"}

# ---- Pure: vote resolution -------------------------------------------------


@pytest.mark.parametrize(("active", "needed"), [(4, 3), (3, 2), (2, 2), (1, 1)])
def test_majority_is_of_all_active_players(active, needed):
    assert elimination_threshold(active) == needed


@pytest.mark.parametrize("round_number", [3, 4, 5])
@pytest.mark.parametrize(
    ("active", "votes", "eliminated"),
    [
        # 3 of 4 eliminates; 2 of 3 eliminates.
        (FOUR, {"b": "a", "c": "a", "d": "a"}, "a"),
        (FOUR, {"a": "b", "c": "b", "d": "b", "b": "a"}, "b"),
        (THREE, {"b": "a", "c": "a"}, "a"),
        (THREE, {"a": "c", "b": "c", "c": "a"}, "c"),
        # Too few votes: a plurality is not a majority of ALL active players.
        (FOUR, {"b": "a", "c": "a"}, None),
        (FOUR, {"b": "a", "c": "a", "d": "b"}, None),
        (FOUR, {"a": "b"}, None),
        (FOUR, {}, None),
        (THREE, {"a": "b"}, None),
        # Ties eliminate nobody.
        (FOUR, {"a": "b", "b": "a", "c": "a", "d": "b"}, None),
        (FOUR, {"a": "b", "b": "c", "c": "d", "d": "a"}, None),
        (THREE, {"a": "b", "b": "c", "c": "a"}, None),
        # Two players left can never reach 2 of 2 (no self-votes).
        (TWO, {"a": "b", "b": "a"}, None),
    ],
)
def test_rounds_three_to_five(round_number, active, votes, eliminated):
    outcome = resolve_votes(round_number, votes, active)
    assert outcome.eliminated_player_id == eliminated
    assert outcome.votes_cast == len(votes)


@pytest.mark.parametrize("round_number", [1, 2])
@pytest.mark.parametrize(
    "votes",
    [{"b": "a", "c": "a", "d": "a"}, {"a": "b", "b": "a", "c": "b", "d": "b"}, {}],
)
def test_rounds_one_and_two_never_eliminate(round_number, votes):
    outcome = resolve_votes(round_number, votes, FOUR)
    assert outcome.eliminated_player_id is None
    assert outcome.votes_cast == len(votes)


@pytest.mark.parametrize(
    "votes",
    [
        {"x": "a", "y": "a", "b": "a"},  # Non-active voters don't count.
        {"b": "x", "c": "x", "d": "x"},  # Non-active candidates don't count.
        {"a": "a", "b": "a", "c": "a"},  # A self-vote never counts.
    ],
)
def test_only_active_players_and_no_self_votes_count(votes):
    assert resolve_votes(3, votes, FOUR).eliminated_player_id is None


# ---- Pure: win priority and early game end -----------------------------------

ESCAPED = MatchOutcome(Winner.NON_MAFIA, WinReason.ESCAPED)
VOTED_OUT = MatchOutcome(Winner.NON_MAFIA, WinReason.MAFIA_ELIMINATED)
PARITY = MatchOutcome(Winner.MAFIA, WinReason.MAFIA_PARITY)
LIMIT = MatchOutcome(Winner.MAFIA, WinReason.ROUND_LIMIT)


@pytest.mark.parametrize(
    ("solved", "mafia_active", "non_mafia", "round_number", "final_done", "expected"),
    [
        (0, True, 3, 3, False, None),
        (7, True, 2, 4, False, None),
        # Early game end, before round 5.
        (0, False, 3, 3, False, VOTED_OUT),
        (0, False, 2, 4, False, VOTED_OUT),
        (0, True, 1, 4, False, PARITY),
        (8, True, 3, 2, False, ESCAPED),
        # Round 5: the limit applies only once the final round has resolved.
        (0, True, 3, 5, False, None),
        (0, True, 3, 5, True, LIMIT),
        # The team's conditions are checked first.
        (8, True, 1, 4, False, ESCAPED),
        (0, False, 1, 5, True, VOTED_OUT),
        (8, False, 3, 5, True, ESCAPED),
    ],
)
def test_win_priority_and_early_end(
    solved, mafia_active, non_mafia, round_number, final_done, expected
):
    assert (
        evaluate_winner(solved, mafia_active, non_mafia, round_number, final_done)
        == expected
    )


# ---- Through the engine (real PostgreSQL; skips without a test database) ---------

game = (
    engine_tests.game
)  # The shared fixture: four players, started, controllable clock.


def cast(game, round_number, ballots):
    for voter, target in ballots:
        game.engine.vote(game.code, bearer(voter), round_number, target.player_id)


def is_active(snap, player):
    return next(p for p in snap.players if p.player_id == player.player_id).is_active


def finish_voting(game, round_number):
    """Advance past this round's VOTING deadline; return the snapshot after resolution."""
    snap = game.snap()
    for _ in range(10):
        if not (snap.phase.value == "VOTING" and snap.round == round_number):
            return snap
        game.clock.advance(snap.seconds_remaining or 1)
        snap = game.snap()
    raise AssertionError(f"voting in round {round_number} never resolved")


@pytest.mark.parametrize("round_number", [3, 4, 5])
def test_three_of_four_eliminates_a_player(game, round_number):
    target = game.town[0]
    to_phase(game, "VOTING", round_number)
    cast(game, round_number, [(p, target) for p in game.players if p is not target])
    snap = finish_voting(game, round_number)
    assert snap.last_round.round == round_number
    assert snap.last_round.eliminated_player_id == target.player_id
    assert not is_active(snap, target)
    if round_number == 5:
        # Round 5 is final: the engine ends the game at the vote (no ROUND_RESULTS,
        # never a round 6). The Mafia survived, so it wins on the round limit.
        assert (snap.phase.value, snap.round) == ("GAME_OVER", 5)
        assert snap.result.reason == WinReason.ROUND_LIMIT
        # The final results reflect the round-5 resolution.
        results = ResultsService(
            PostgresRepository(game.db), MatchRepository(game.db)
        ).results(game.code, bearer(target))
        assert (results.winner, results.reason, results.final_round) == (
            Winner.MAFIA,
            WinReason.ROUND_LIMIT,
            5,
        )
    else:
        assert (snap.phase.value, snap.round) == ("ROUND_RESULTS", round_number)


@pytest.mark.parametrize("round_number", [1, 2])
def test_rounds_one_and_two_never_eliminate_in_play(game, round_number):
    target = game.players[3]
    to_phase(game, "VOTING", round_number)
    cast(game, round_number, [(p, target) for p in game.players[:3]])
    snap = to_phase(game, "ROUND_RESULTS", round_number)
    assert snap.last_round.eliminated_player_id is None
    assert all(p.is_active for p in snap.players)


@pytest.mark.parametrize("ballot", ["tie", "two_votes", "one_vote", "abstain"])
def test_ties_and_too_few_votes_eliminate_nobody(game, ballot):
    a, b, c, d = game.players
    ballots = {
        "tie": [(a, b), (b, a), (c, a), (d, b)],
        "two_votes": [(a, b), (c, b)],
        "one_vote": [(a, b)],
        "abstain": [],
    }[ballot]
    to_phase(game, "VOTING", 3)
    cast(game, 3, ballots)
    snap = to_phase(game, "ROUND_RESULTS", 3)
    assert snap.last_round.eliminated_player_id is None
    assert snap.last_round.votes_cast == len(ballots)
    assert all(p.is_active for p in snap.players)


def test_two_of_three_eliminates_and_eliminated_players_cannot_vote(game):
    out, second, third = game.town
    to_phase(game, "VOTING", 3)
    cast(game, 3, [(second, out), (third, out), (game.mafia, out)])
    to_phase(game, "VOTING", 4)
    # The eliminated player can neither vote nor be voted for.
    assert error_of(
        lambda: game.engine.vote(game.code, bearer(out), 4, second.player_id)
    ) == (403, "PLAYER_ELIMINATED")
    assert error_of(
        lambda: game.engine.vote(game.code, bearer(second), 4, out.player_id)
    ) == (409, "INELIGIBLE_CANDIDATE")
    assert game.snap(second).voting.threshold == 2
    # 2 of 3 vote out the Mafia: the game ends early, in round 4.
    cast(game, 4, [(second, game.mafia), (third, game.mafia)])
    game.clock.advance(game.snap().seconds_remaining or 0)
    snap = game.snap()
    assert (snap.phase.value, snap.round) == ("GAME_OVER", 4)
    assert (snap.result.winner, snap.result.reason) == (
        Winner.NON_MAFIA,
        WinReason.MAFIA_ELIMINATED,
    )


@pytest.mark.parametrize("round_number", [3, 4, 5])
def test_voting_out_the_mafia_ends_the_game_that_round(game, round_number):
    to_phase(game, "VOTING", round_number)
    cast(game, round_number, [(p, game.mafia) for p in game.town])
    game.clock.advance(game.snap().seconds_remaining or 0)
    snap = game.snap()
    assert (snap.phase.value, snap.round) == ("GAME_OVER", round_number)
    assert snap.result.reason == WinReason.MAFIA_ELIMINATED


@pytest.mark.parametrize("first_round", [3, 4])
def test_four_to_three_to_two_players_ends_at_mafia_parity(game, first_round):
    """Two non-Mafia eliminations in a row: 4 -> 3 active, then 3 -> 2 ends the game.

    Starting at round 4, the second elimination is in the final round: parity
    is checked before the round limit, so the reason is MAFIA_PARITY.
    """
    first, second, third = game.town
    to_phase(game, "VOTING", first_round)
    cast(game, first_round, [(second, first), (third, first), (game.mafia, first)])
    snap = finish_voting(game, first_round)
    assert sum(p.is_active for p in snap.players) == 3
    to_phase(game, "VOTING", first_round + 1)
    assert game.snap(second).voting.threshold == 2
    cast(game, first_round + 1, [(game.mafia, second), (third, second)])
    snap = finish_voting(game, first_round + 1)
    assert sum(p.is_active for p in snap.players) == 2
    assert (snap.phase.value, snap.round) == ("GAME_OVER", first_round + 1)
    assert (snap.result.winner, snap.result.reason) == (
        Winner.MAFIA,
        WinReason.MAFIA_PARITY,
    )
