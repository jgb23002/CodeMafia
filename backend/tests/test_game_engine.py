"""Round engine: timeline, catch-up, voting, sabotage, wins, staleness and privacy.

Runs against real PostgreSQL with a controllable clock shared by every service.
"""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from backend.app.challenges import ChallengeService
from backend.app.challenges.postgres import PostgresChallengeRepository
from backend.app.config import Settings
from backend.app.db.seeds import seed_challenges
from backend.app.game.postgres import PostgresGameRepository
from backend.app.game.rules import (
    PhaseTimings,
    challenge_window,
    elimination_threshold,
    resolve_votes,
)
from backend.app.game.service import GameService
from backend.app.main import create_app
from backend.app.matches import MatchRepository
from backend.app.results import ResultsService
from backend.app.sabotage import SabotageAction
from backend.app.sessions import SessionService
from backend.app.sessions.postgres import PostgresRepository
from backend.app.sessions.service import SessionError

ANSWERS = {"CM01": "12", "CM02": "HELLO", "CM03": "3", "CM04": "42"}
TIMINGS = PhaseTimings()  # 15 / 120 / 60 / 30 / 10
ROUND_SECONDS = 15 + 120 + 60 + 30 + 10


# ---- pure rules ------------------------------------------------------------


def test_resolve_votes_never_eliminates_in_rounds_one_and_two():
    active = {"a", "b", "c", "d"}
    votes = {"a": "d", "b": "d", "c": "d", "d": "a"}
    for round_number in (1, 2):
        outcome = resolve_votes(round_number, votes, active)
        assert outcome.eliminated_player_id is None
        assert outcome.votes_cast == 4


def test_resolve_votes_requires_strict_majority_of_active_players():
    active = {"a", "b", "c", "d"}
    assert (
        resolve_votes(3, {"a": "d", "b": "d", "c": "d"}, active).eliminated_player_id
        == "d"
    )
    assert resolve_votes(3, {"a": "d", "b": "d"}, active).eliminated_player_id is None
    tie = {"a": "c", "b": "c", "c": "a", "d": "a"}
    assert resolve_votes(4, tie, active).eliminated_player_id is None
    three = {"a", "b", "c"}
    assert resolve_votes(4, {"a": "c", "b": "c"}, three).eliminated_player_id == "c"


def test_resolve_votes_ignores_inactive_voters_targets_and_self_votes():
    active = {"a", "b", "c"}
    votes = {"a": "a", "x": "b", "b": "x", "c": "b"}
    outcome = resolve_votes(5, votes, active)
    assert outcome.votes_cast == 1
    assert outcome.eliminated_player_id is None


def test_thresholds_windows_and_timing_configuration():
    assert [elimination_threshold(n) for n in (4, 3, 2)] == [3, 2, 2]
    assert challenge_window(120, False) == 120
    assert challenge_window(120, True) == 90
    assert challenge_window(40, True) == 15
    assert challenge_window(10, True) == 10
    assert PhaseTimings.parse("5, 30,10,10,3") == PhaseTimings(5, 30, 10, 10, 3)
    assert PhaseTimings.parse("") == PhaseTimings()
    for bad in ("1,2,3", "a,b,c,d,e", "0,1,1,1,1"):
        with pytest.raises(ValueError):
            PhaseTimings.parse(bad)


# ---- PostgreSQL engine -----------------------------------------------------


class Clock:
    def __init__(self):
        self.now = datetime(2026, 11, 30, 18, 0, tzinfo=UTC)

    def __call__(self):
        return self.now

    def advance(self, seconds: float):
        self.now += timedelta(seconds=seconds)


@pytest.fixture
def game(pg_database):
    seed_challenges(pg_database)
    clock = Clock()
    sessions = SessionService(PostgresRepository(pg_database))
    engine = GameService(PostgresGameRepository(pg_database), clock=clock)
    challenges = ChallengeService(PostgresChallengeRepository(pg_database), clock=clock)
    host = sessions.create("Host")
    players = [host] + [sessions.join(host.room_code, f"Guest {i}") for i in range(3)]
    sessions.start(host.room_code, bearer(host))
    roles = {
        p.player_id: sessions.private_state(host.room_code, bearer(p)).my_role.value
        for p in players
    }

    class Game:
        pass

    g = Game()
    g.db, g.clock, g.engine, g.challenges, g.sessions = (
        pg_database,
        clock,
        engine,
        challenges,
        sessions,
    )
    g.code, g.players, g.roles = host.room_code, players, roles
    g.mafia = next(p for p in players if roles[p.player_id] == "MAFIA")
    g.town = [p for p in players if roles[p.player_id] != "MAFIA"]
    g.snap = lambda player=host: engine.snapshot(g.code, bearer(player))
    return g


def bearer(player):
    return f"Bearer {player.player_token}"


def error_of(call):
    with pytest.raises(SessionError) as caught:
        call()
    return caught.value.status, caught.value.code


def to_phase(g, phase, round_number=None):
    """Advance the clock to each phase deadline until the requested phase is reached."""
    for _ in range(40):
        snap = g.snap()
        if snap.phase.value == phase and (round_number in (None, snap.round)):
            return snap
        g.clock.advance(snap.seconds_remaining or 0)
    raise AssertionError(f"never reached {phase} {round_number}")


def test_round_timeline_follows_server_deadlines(game):
    first = game.snap()
    assert (first.phase.value, first.round, first.seconds_remaining) == (
        "SABOTAGE",
        1,
        15,
    )
    versions = [first.state_version]
    expected = [
        ("CHALLENGE", 1, 120),
        ("DISCUSSION", 1, 60),
        ("VOTING", 1, 30),
        ("ROUND_RESULTS", 1, 10),
        ("SABOTAGE", 2, 15),
    ]
    for phase, round_number, window in expected:
        game.clock.advance(game.snap().seconds_remaining)
        snap = game.snap()
        assert (snap.phase.value, snap.round, snap.seconds_remaining) == (
            phase,
            round_number,
            window,
        )
        versions.append(snap.state_version)
    assert versions == sorted(versions) and len(set(versions)) == len(versions)
    assert game.snap().last_round.round == 1
    assert game.snap().last_round.eliminated_player_id is None


def test_one_late_poll_catches_up_from_persisted_deadlines(game):
    game.snap()  # opens round 1 SABOTAGE at t0
    game.clock.advance(2 * ROUND_SECONDS + 15 + 7)
    snap = game.snap(game.players[2])
    assert (snap.phase.value, snap.round) == ("CHALLENGE", 3)
    # The window started at its scheduled time, not at the late poll.
    assert snap.seconds_remaining == 120 - 7


def test_every_browser_sees_the_same_synchronized_state(game):
    game.clock.advance(3)
    snaps = [game.snap(p) for p in game.players]
    shared = {
        (s.phase, s.round, s.phase_deadline, s.state_version, s.solved_count)
        for s in snaps
    }
    assert len(shared) == 1
    assert [s.me.player_id for s in snaps] == [p.player_id for p in game.players]
    assert all(all(p.connected for p in s.players) for s in snaps[-1:])


def test_presence_marks_quiet_players_disconnected_without_pausing(game):
    for p in game.players:
        game.snap(p)
    game.clock.advance(16)
    snap = game.snap(game.players[0])
    connected = {p.player_id: p.connected for p in snap.players}
    assert connected[game.players[0].player_id] is True
    assert not any(connected[p.player_id] for p in game.players[1:])
    assert snap.phase.value == "CHALLENGE"  # timers kept running


def test_challenge_closes_early_when_both_round_challenges_are_solved(game):
    to_phase(game, "CHALLENGE", 1)
    for cid in ("CM01", "CM02"):
        game.challenges.answer(game.code, bearer(game.players[0]), cid, ANSWERS[cid])
    snap = game.snap()
    assert (snap.phase.value, snap.solved_count, snap.seconds_remaining) == (
        "DISCUSSION",
        2,
        60,
    )


def test_wrong_answers_shorten_the_shared_challenge_deadline(game):
    to_phase(game, "CHALLENGE", 1)
    game.challenges.answer(game.code, bearer(game.players[1]), "CM01", "nope")
    assert game.snap().seconds_remaining == 105


def test_stale_answer_round_is_rejected(game):
    to_phase(game, "CHALLENGE", 1)
    status, code = error_of(
        lambda: game.challenges.answer(
            game.code, bearer(game.players[0]), "CM01", "12", expected_round=2
        )
    )
    assert (status, code) == (409, "STALE_STATE")


def test_reduce_time_sabotage_shortens_only_this_rounds_challenge(game):
    snap = game.snap(game.mafia)
    assert snap.sabotage.can_act and snap.sabotage.remaining == 3
    accepted = game.engine.sabotage(
        game.code, bearer(game.mafia), 1, SabotageAction.REDUCE_TIME
    )
    assert accepted.remaining_sabotages == 2
    # Nobody can tell during SABOTAGE whether the Mafia acted.
    assert game.snap(game.town[0]).effects.time_reduced is False
    challenge = to_phase(game, "CHALLENGE", 1)
    assert challenge.seconds_remaining == 90 and challenge.effects.time_reduced
    round_two = to_phase(game, "CHALLENGE", 2)
    assert round_two.seconds_remaining == 120 and not round_two.effects.time_reduced


def test_hide_clue_masks_the_escape_prompt_for_thirty_seconds(game):
    game.snap()
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.HIDE_CLUE)
    to_phase(game, "CHALLENGE", 1)
    board = game.challenges.board(game.code, bearer(game.town[0]))
    coding, escape = board["challenges"]
    assert "hidden by a sabotage" in escape["prompt"]
    assert "hidden" not in coding["prompt"]
    assert board["clue_hidden_until"] is not None
    assert game.snap().effects.clue_hidden_until is not None
    game.clock.advance(30)
    board = game.challenges.board(game.code, bearer(game.town[0]))
    assert "hidden by a sabotage" not in board["challenges"][1]["prompt"]
    assert board["clue_hidden_until"] is None


def test_sabotage_rules_are_enforced_by_the_server(game):
    game.snap()
    town = game.town[0]
    assert error_of(
        lambda: game.engine.sabotage(
            game.code, bearer(town), 1, SabotageAction.HIDE_CLUE
        )
    ) == (403, "MAFIA_ONLY")
    assert error_of(
        lambda: game.engine.sabotage(
            game.code, bearer(game.mafia), 2, SabotageAction.HIDE_CLUE
        )
    ) == (409, "STALE_STATE")
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.HIDE_CLUE)
    assert error_of(
        lambda: game.engine.sabotage(
            game.code, bearer(game.mafia), 1, SabotageAction.REDUCE_TIME
        )
    ) == (409, "SABOTAGE_LIMIT")
    game.clock.advance(15)
    assert error_of(
        lambda: game.engine.sabotage(
            game.code, bearer(game.mafia), 1, SabotageAction.REDUCE_TIME
        )
    ) == (409, "WRONG_PHASE")


def test_sabotage_is_limited_to_three_per_match(game):
    for round_number in (1, 2, 3):
        to_phase(game, "SABOTAGE", round_number)
        game.engine.sabotage(
            game.code, bearer(game.mafia), round_number, SabotageAction.HIDE_CLUE
        )
    to_phase(game, "SABOTAGE", 4)
    assert game.snap(game.mafia).sabotage.can_act is False
    assert error_of(
        lambda: game.engine.sabotage(
            game.code, bearer(game.mafia), 4, SabotageAction.HIDE_CLUE
        )
    ) == (409, "SABOTAGE_LIMIT")


def test_voting_validation_and_stale_rejection(game):
    a, b = game.players[0], game.players[1]
    assert error_of(lambda: game.engine.vote(game.code, bearer(a), 1, b.player_id)) == (
        409,
        "WRONG_PHASE",
    )
    to_phase(game, "VOTING", 1)
    checks = [
        ((2, b.player_id), (409, "STALE_STATE")),
        ((1, a.player_id), (409, "INELIGIBLE_CANDIDATE")),
        ((1, "00000000-0000-4000-8000-000000000000"), (404, "CANDIDATE_NOT_FOUND")),
        ((1, "not-a-uuid"), (404, "CANDIDATE_NOT_FOUND")),
    ]
    for (round_number, target), expected in checks:
        assert (
            error_of(
                lambda r=round_number, t=target: game.engine.vote(
                    game.code, bearer(a), r, t
                )
            )
            == expected
        )
    accepted = game.engine.vote(game.code, bearer(a), 1, b.player_id)
    assert accepted.round == 1 and accepted.phase.value == "VOTING"
    assert error_of(lambda: game.engine.vote(game.code, bearer(a), 1, b.player_id)) == (
        409,
        "DUPLICATE_VOTE",
    )
    voting = game.snap(a).voting
    assert (voting.votes_cast, voting.has_voted, voting.my_vote) == (
        1,
        True,
        b.player_id,
    )
    other = game.snap(b).voting
    assert (other.has_voted, other.my_vote, other.can_eliminate) == (False, None, False)


def test_rounds_one_and_two_record_votes_without_elimination(game):
    to_phase(game, "VOTING", 1)
    target = game.players[3]
    for voter in game.players[:3]:
        game.engine.vote(game.code, bearer(voter), 1, target.player_id)
    game.engine.vote(game.code, bearer(target), 1, game.players[0].player_id)
    snap = game.snap()  # all voted: closes early
    assert snap.phase.value == "ROUND_RESULTS"
    assert snap.last_round.votes_cast == 4
    assert snap.last_round.eliminated_player_id is None
    assert all(p.is_active for p in snap.players)


def vote_out(game, round_number, target, voters):
    to_phase(game, "VOTING", round_number)
    for voter in voters:
        game.engine.vote(game.code, bearer(voter), round_number, target.player_id)


def test_eliminating_the_mafia_ends_the_match_for_non_mafia(game, pg_database):
    voters = [p for p in game.players if p is not game.mafia]
    vote_out(game, 3, game.mafia, voters)
    game.clock.advance(30)
    snap = game.snap(game.town[0])
    assert snap.phase.value == "GAME_OVER"
    assert (snap.result.winner.value, snap.result.reason.value) == (
        "NON_MAFIA",
        "MAFIA_ELIMINATED",
    )
    results = ResultsService(
        PostgresRepository(pg_database), MatchRepository(pg_database)
    ).results(game.code, bearer(game.town[0]))
    assert results.winner.value == "NON_MAFIA" and results.final_round == 3
    assert {p.player_id: p.role.value for p in results.players} == game.roles
    # Terminal: no further transitions, no more actions.
    game.clock.advance(10_000)
    assert game.snap().phase.value == "GAME_OVER"
    assert error_of(
        lambda: game.engine.vote(game.code, bearer(voters[0]), 3, voters[1].player_id)
    ) == (409, "WRONG_PHASE")


def test_eliminated_player_cannot_act_and_mafia_wins_at_parity(game):
    first, second, third = game.town
    vote_out(game, 3, first, [second, third, game.mafia])
    snap = to_phase(game, "SABOTAGE", 4)
    assert snap.last_round.eliminated_player_id == first.player_id
    assert not next(p for p in snap.players if p.player_id == first.player_id).is_active
    assert game.snap(first).me.is_active is False
    to_phase(game, "CHALLENGE", 4)
    assert error_of(
        lambda: game.challenges.answer(game.code, bearer(first), "CM07", "16")
    ) == (403, "PLAYER_ELIMINATED")
    to_phase(game, "VOTING", 4)
    assert error_of(
        lambda: game.engine.vote(game.code, bearer(first), 4, second.player_id)
    ) == (403, "PLAYER_ELIMINATED")
    assert game.snap(second).voting.threshold == 2
    game.engine.vote(game.code, bearer(game.mafia), 4, second.player_id)
    game.engine.vote(game.code, bearer(third), 4, second.player_id)
    game.engine.vote(game.code, bearer(second), 4, game.mafia.player_id)
    snap = game.snap()
    assert snap.phase.value == "GAME_OVER"
    assert (snap.result.winner.value, snap.result.reason.value) == (
        "MAFIA",
        "MAFIA_PARITY",
    )


def test_mafia_wins_when_round_five_ends_without_escape(game):
    snap = to_phase(game, "GAME_OVER")
    assert snap.round == 5
    assert (snap.result.winner.value, snap.result.reason.value) == (
        "MAFIA",
        "ROUND_LIMIT",
    )
    assert snap.phase_deadline is None and snap.seconds_remaining is None


def test_snapshot_never_leaks_other_roles_votes_or_credentials(game):
    to_phase(game, "VOTING", 1)
    game.engine.vote(game.code, bearer(game.players[0]), 1, game.players[1].player_id)
    for player in game.players:
        body = game.snap(player).model_dump(mode="json")
        text = str(body)
        assert body["me"]["role"] == game.roles[player.player_id]
        assert all(
            set(p)
            == {
                "player_id",
                "display_name",
                "is_host",
                "is_active",
                "connected",
                "is_bot",
                "avatar_id",
            }
            and not p["is_bot"]
            for p in body["players"]
        )
        for other in game.players:
            assert other.player_token not in text
        assert set(body["voting"]) == {
            "votes_cast",
            "eligible_voters",
            "has_voted",
            "my_vote",
            "can_eliminate",
            "threshold",
        }
        is_mafia = game.roles[player.player_id] == "MAFIA"
        assert (body["sabotage"] is not None) == is_mafia
        assert "answer_key" not in text and "HELLO" not in text


def test_game_http_contract(pg_database):
    seed_challenges(pg_database)
    settings = Settings(
        database_url=pg_database.url, phase_timings=PhaseTimings(5, 20, 5, 5, 3)
    )
    with TestClient(create_app(settings, database=pg_database)) as client:
        host = client.post("/api/sessions", json={"display_name": "Host"}).json()
        code = host["room_code"]
        auth = {"Authorization": f"Bearer {host['player_token']}"}
        waiting = client.get(f"/api/sessions/{code}/game", headers=auth)
        assert waiting.status_code == 409
        assert waiting.json()["error"]["code"] == "GAME_NOT_STARTED"
        unauthenticated = client.get(f"/api/sessions/{code}/game")
        assert unauthenticated.status_code == 401
        assert unauthenticated.headers["www-authenticate"] == "Bearer"
        for i in range(3):
            client.post(f"/api/sessions/{code}/join", json={"display_name": f"G{i}"})
        client.post(f"/api/sessions/{code}/start", json={}, headers=auth)
        response = client.get(f"/api/sessions/{code}/game", headers=auth)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert "Authorization" in response.headers["vary"]
        body = response.json()
        assert (body["phase"], body["round"], body["seconds_remaining"]) == (
            "SABOTAGE",
            1,
            5,
        )
        bad_vote = client.post(
            f"/api/sessions/{code}/votes",
            json={"round": "1", "candidate_player_id": host["player_id"]},
            headers=auth,
        )
        assert bad_vote.status_code == 422
        bad_action = client.post(
            f"/api/sessions/{code}/sabotage",
            json={"round": 1, "action": "EXPLODE"},
            headers=auth,
        )
        assert bad_action.status_code == 422
        assert "EXPLODE" not in bad_action.text


def test_simultaneous_polls_at_a_deadline_apply_one_transition(game):
    from concurrent.futures import ThreadPoolExecutor

    before = game.snap()
    game.clock.advance(15)
    with ThreadPoolExecutor(max_workers=4) as pool:
        snaps = list(pool.map(game.snap, game.players * 3))
    assert {(s.phase.value, s.round) for s in snaps} == {("CHALLENGE", 1)}
    # Exactly one SABOTAGE -> CHALLENGE transition was recorded.
    assert {s.state_version for s in snaps} == {before.state_version + 1}
    assert {s.phase_deadline for s in snaps} == {snaps[0].phase_deadline}


def test_concurrent_votes_are_serialized_and_close_voting_once(game):
    from concurrent.futures import ThreadPoolExecutor

    to_phase(game, "VOTING", 1)
    pairs = [(p, game.players[(i + 1) % 4]) for i, p in enumerate(game.players)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(
            pool.map(
                lambda pair: game.engine.vote(
                    game.code, bearer(pair[0]), 1, pair[1].player_id
                ),
                pairs,
            )
        )
    assert all(r.accepted for r in results)
    snap = game.snap()
    assert snap.phase.value == "ROUND_RESULTS" and snap.last_round.votes_cast == 4
