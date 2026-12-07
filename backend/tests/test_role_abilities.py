# ruff: noqa: F811
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from random import Random
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app.game import bots
from backend.app.game.postgres import PostgresGameRepository
from backend.app.game.role_abilities import AbilityAction as Action
from backend.app.game.router import create_game_router
from backend.app.game.rules import PhaseTimings
from backend.app.game.service import GameService
from backend.app.sabotage import SabotageAction
from backend.tests.test_game_engine import bearer, error_of, game, to_phase  # noqa: F401

pytestmark = pytest.mark.postgres


def seat(game, role):
    return next(p for p in game.players if game.roles[p.player_id] == role)


def use(game, player, action, *, target=None, request_id=None, round_number=None):
    return game.engine.use_role_ability(
        game.code,
        bearer(player),
        round_number if round_number is not None else game.snap(player).round,
        action,
        request_id or str(uuid4()),
        target,
    )


def remaining(game, player):
    return game.snap(player).role_ability.remaining


@pytest.mark.parametrize("round_number", [1, 2])
def test_investigation_is_locked_until_round_three(game, round_number):
    detective = seat(game, "DETECTIVE")
    to_phase(game, "DISCUSSION", round_number)
    assert error_of(
        lambda: use(game, detective, Action.INVESTIGATE, target=game.mafia.player_id)
    ) == (409, "ABILITY_LOCKED")
    assert remaining(game, detective) == 1


@pytest.mark.parametrize("target_role", ["MAFIA", "HACKER"])
def test_private_investigation_persists_and_does_not_signal_public_state(
    game, target_role
):
    detective = seat(game, "DETECTIVE")
    target = seat(game, target_role)
    to_phase(game, "DISCUSSION", 3)
    before = game.snap(target)
    request_id = str(uuid4())
    result = use(
        game,
        detective,
        Action.INVESTIGATE,
        target=target.player_id,
        request_id=request_id,
    )
    assert result.investigation.is_mafia is (target_role == "MAFIA")
    assert result.investigation.display_name
    assert set(result.investigation.model_dump()) == {
        "is_mafia",
        "player_id",
        "display_name",
    }
    assert remaining(game, detective) == 0
    assert (
        use(
            game,
            detective,
            Action.INVESTIGATE,
            target=target.player_id,
            request_id=request_id,
        )
        == result
    )
    assert error_of(
        lambda: use(game, detective, Action.INVESTIGATE, target=target.player_id)
    ) == (409, "ABILITY_USED")
    assert error_of(
        lambda: use(
            game,
            detective,
            Action.INVESTIGATE,
            target=detective.player_id,
            request_id=request_id,
        )
    ) == (409, "ABILITY_REQUEST_CONFLICT")
    # A new engine instance sees the same persisted receipt after a later phase.
    to_phase(game, "VOTING", 3)
    restarted = GameService(PostgresGameRepository(game.db), clock=game.clock)
    assert (
        restarted.snapshot(game.code, bearer(detective)).role_ability.last_use == result
    )
    for viewer in game.players:
        chat = restarted.chat_messages(game.code, bearer(viewer), 0)
        assert not chat.messages
        assert all("role" not in member.model_dump() for member in chat.players)
        if viewer != detective:
            public = game.snap(viewer)
            assert not public.system_events
            assert public.role_ability is None or public.role_ability.last_use is None
            assert not any("role" in member.model_dump() for member in public.players)
    with game.db.connect() as conn:
        stored_version = conn.execute(
            "SELECT state_version FROM sessions WHERE id = %s", (detective.session_id,)
        ).fetchone()["state_version"]
        # DISCUSSION -> VOTING is the only version change after the original snapshot.
        assert stored_version == before.state_version + 1
        assert (
            conn.execute("SELECT count(*) AS total FROM votes").fetchone()["total"] == 0
        )


def test_investigation_rejects_wrong_phase_and_ineligible_targets(game):
    detective = seat(game, "DETECTIVE")
    invalid = seat(game, "HACKER")
    outside = game.sessions.create("Outside")
    to_phase(game, "CHALLENGE", 3)
    assert error_of(
        lambda: use(game, detective, Action.INVESTIGATE, target=game.mafia.player_id)
    ) == (409, "WRONG_PHASE")
    to_phase(game, "DISCUSSION", 3)
    with game.engine.repository.transaction() as tx:
        tx.get_room(game.code, lock="exclusive")
        tx.eliminate(detective.session_id, invalid.player_id, 3)
    for target in (
        detective.player_id,
        invalid.player_id,
        outside.player_id,
        str(uuid4()),
    ):
        assert error_of(
            lambda target=target: use(
                game, detective, Action.INVESTIGATE, target=target
            )
        ) == (409, "ABILITY_TARGET")
    assert remaining(game, detective) == 1
    with game.engine.repository.transaction() as tx:
        tx.get_room(game.code, lock="exclusive")
        tx.eliminate(detective.session_id, detective.player_id, 3)
    assert error_of(
        lambda: use(game, detective, Action.INVESTIGATE, target=game.mafia.player_id)
    ) == (403, "PLAYER_ELIMINATED")


def test_clue_recovery_stops_hiding_and_preserves_mafia_usage(game):
    hacker = seat(game, "HACKER")
    civilian = seat(game, "CIVILIAN")
    game.snap()
    assert error_of(lambda: use(game, hacker, Action.RECOVER_CLUE)) == (
        409,
        "WRONG_PHASE",
    )
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.HIDE_CLUE)
    to_phase(game, "CHALLENGE", 1)
    initial = game.challenges.board(game.code, bearer(civilian))
    assert initial["clue_hidden_until"]
    assert "hidden" in initial["challenges"][1]["prompt"]
    assert error_of(lambda: use(game, hacker, Action.RESTORE_TIME)) == (
        409,
        "ABILITY_NO_SABOTAGE",
    )
    assert remaining(game, hacker) == 1
    game.clock.advance(2)
    assert use(game, hacker, Action.RECOVER_CLUE).seconds_added is None
    board = game.challenges.board(game.code, bearer(civilian))
    assert board["clue_hidden_until"] is None
    assert board["challenges"][1]["prompt"] != initial["challenges"][1]["prompt"]
    assert board["deadline"] == initial["deadline"]
    for player in game.players:
        assert [event.model_dump() for event in game.snap(player).system_events] == [
            {"round": 1, "action": "RECOVER_CLUE"}
        ]
    with game.engine.repository.transaction() as tx:
        assert (
            tx.clue_hidden_until(
                civilian.session_id, 1, game.clock() - timedelta(seconds=1)
            )
            is not None
        )
    assert game.snap(game.mafia).sabotage.remaining == 2
    assert remaining(game, hacker) == 0
    for action in (Action.RECOVER_CLUE, Action.RESTORE_TIME):
        assert error_of(lambda action=action: use(game, hacker, action)) == (
            409,
            "ABILITY_USED",
        )


@pytest.mark.parametrize(("window", "removed"), [(120, 30), (40, 25), (10, 0)])
def test_hacker_restores_only_recorded_seconds_and_civilian_adds_fifteen(
    game, window, removed
):
    game.engine.timings = PhaseTimings(challenge=window)
    hacker, civilian = seat(game, "HACKER"), seat(game, "CIVILIAN")
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.REDUCE_TIME)
    initial = to_phase(game, "CHALLENGE", 1)
    assert initial.seconds_remaining == window - removed
    game.clock.advance(3)
    if removed:
        if window == 120:
            game.challenges.answer(game.code, bearer(civilian), "CM01", "wrong", 1)
            shortened = game.snap(civilian)
            assert datetime.fromisoformat(
                initial.phase_deadline
            ) - datetime.fromisoformat(shortened.phase_deadline) == timedelta(
                seconds=15
            )
        decreased = datetime.fromisoformat(game.snap(civilian).phase_deadline)
        assert use(game, hacker, Action.RESTORE_TIME).seconds_added == removed
        after = game.snap(civilian)
        assert datetime.fromisoformat(after.phase_deadline) - decreased == timedelta(
            seconds=removed
        )
        assert not after.effects.time_reduced
    else:
        assert error_of(lambda: use(game, hacker, Action.RESTORE_TIME)) == (
            409,
            "ABILITY_NO_SABOTAGE",
        )
    pre_extension = game.snap(civilian).seconds_remaining
    assert use(game, civilian, Action.EXTEND_TIME).seconds_added == 15
    counts = {game.snap(player).seconds_remaining for player in game.players}
    assert counts == {pre_extension + 15}
    assert remaining(game, civilian) == 0
    assert error_of(lambda: use(game, civilian, Action.EXTEND_TIME)) == (
        409,
        "ABILITY_USED",
    )


@pytest.mark.parametrize("closed_by_solve", [False, True])
def test_closed_round_rejects_hacker_and_civilian_without_usage(game, closed_by_solve):
    hacker, civilian = seat(game, "HACKER"), seat(game, "CIVILIAN")
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.REDUCE_TIME)
    challenge = to_phase(game, "CHALLENGE", 1)
    if closed_by_solve:
        for cid, answer in [("CM01", "12"), ("CM02", "HELLO")]:
            assert game.challenges.answer(game.code, bearer(civilian), cid, answer, 1)[
                "correct"
            ]
    else:
        game.clock.advance(challenge.seconds_remaining)
    for player, action in [
        (hacker, Action.RESTORE_TIME),
        (civilian, Action.EXTEND_TIME),
    ]:
        assert error_of(
            lambda player=player, action=action: use(game, player, action)
        ) == (409, "WRONG_PHASE")
        assert remaining(game, player) == 1


def test_civilian_without_sabotage_and_concurrent_requests(game):
    civilian = seat(game, "CIVILIAN")
    to_phase(game, "SABOTAGE", 1)
    assert error_of(lambda: use(game, civilian, Action.EXTEND_TIME)) == (
        409,
        "WRONG_PHASE",
    )
    initial = to_phase(game, "CHALLENGE", 1)
    request_id = str(uuid4())
    with ThreadPoolExecutor(max_workers=4) as pool:
        receipts = list(
            pool.map(
                lambda _: use(
                    game,
                    civilian,
                    Action.EXTEND_TIME,
                    request_id=request_id,
                    round_number=1,
                ),
                range(4),
            )
        )
    assert all(receipt == receipts[0] for receipt in receipts)
    assert game.snap(civilian).seconds_remaining == initial.seconds_remaining + 15
    assert [e.action for e in game.snap(civilian).system_events] == [Action.EXTEND_TIME]
    assert error_of(
        lambda: use(game, civilian, Action.EXTEND_TIME, round_number=2)
    ) == (409, "STALE_STATE")


def test_civilian_concurrent_different_requests_spend_one_use(game):
    civilian = seat(game, "CIVILIAN")
    initial = to_phase(game, "CHALLENGE", 1)
    with ThreadPoolExecutor(max_workers=2) as pool:
        made = [
            pool.submit(use, game, civilian, Action.EXTEND_TIME, round_number=1)
            for _ in range(2)
        ]
        rejected = [future.exception() for future in made]
    assert sum(error is None for error in rejected) == 1
    assert [error.code for error in rejected if error is not None] == ["ABILITY_USED"]
    assert game.snap(civilian).seconds_remaining == initial.seconds_remaining + 15


def test_hacker_cannot_recover_a_clue_after_it_returns(game):
    hacker = seat(game, "HACKER")
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.HIDE_CLUE)
    to_phase(game, "CHALLENGE", 1)
    game.clock.advance(31)
    assert not game.snap(hacker).effects.clue_hidden_until
    assert error_of(lambda: use(game, hacker, Action.RECOVER_CLUE)) == (
        409,
        "ABILITY_NO_SABOTAGE",
    )
    assert remaining(game, hacker) == 1


def test_bot_cannot_reopen_an_expired_challenge_on_catch_up(game):
    civilian = seat(game, "CIVILIAN")
    viewer = seat(game, "HACKER")
    initial = to_phase(game, "CHALLENGE", 1)
    with game.engine.repository.transaction() as tx:
        tx.get_room(game.code, lock="exclusive")
        tx.connection.execute(
            "UPDATE sessions SET mode = 'PUBLIC' WHERE id = %s", (civilian.session_id,)
        )
        tx.connection.execute(
            "UPDATE players SET is_bot = true WHERE id = %s", (civilian.player_id,)
        )
        tx.record_attempt(
            str(uuid4()),
            civilian.session_id,
            civilian.player_id,
            "CM01",
            "Earlier attempt",
            False,
        )
    game.engine.bot_challenges = game.challenges
    game.clock.advance(initial.seconds_remaining + 1)
    assert game.snap(viewer).phase.value == "DISCUSSION"
    with game.engine.repository.transaction() as tx:
        assert tx.ability_use(civilian.session_id, civilian.player_id) is None


def test_http_rejects_cross_room_forged_fields_wrong_roles_and_private_cache(game):
    detective, hacker = seat(game, "DETECTIVE"), seat(game, "HACKER")
    stranger = game.sessions.create("Outsider")
    to_phase(game, "DISCUSSION", 3)
    app = FastAPI()
    app.include_router(create_game_router(lambda: game.engine))
    path = f"/api/sessions/{game.code}/role-abilities"
    payload = {
        "round": 3,
        "action": "INVESTIGATE",
        "request_id": str(uuid4()),
        "target_player_id": game.mafia.player_id,
    }
    with TestClient(app) as client:
        assert client.post(path, json=payload).status_code == 401
        for player, expected in [
            (stranger, "NOT_ROOM_MEMBER"),
            (hacker, "ABILITY_ROLE"),
            (game.mafia, "ABILITY_ROLE"),
        ]:
            response = client.post(
                path, json=payload, headers={"Authorization": bearer(player)}
            )
            assert (response.status_code, response.json()["error"]["code"]) == (
                403,
                expected,
            )
            assert "is_mafia" not in response.text
        headers = {"Authorization": bearer(detective)}
        for field in ("role", "actor_id", "seconds_added", "phase"):
            response = client.post(
                path, json={**payload, field: "forged"}, headers=headers
            )
            assert response.status_code == 422 and "forged" not in response.text
        result = client.post(path, json=payload, headers=headers)
        assert result.status_code == 200
        assert result.headers["cache-control"] == "no-store"
        assert result.headers["vary"] == "Authorization"
        assert result.json()["investigation"]["is_mafia"] is True


@pytest.mark.parametrize(
    ("bot_role", "phase", "round_number", "action"),
    [
        ("MAFIA", "SABOTAGE", 1, None),
        ("DETECTIVE", "DISCUSSION", 3, Action.INVESTIGATE),
        ("HACKER", "CHALLENGE", 1, Action.RECOVER_CLUE),
        ("CIVILIAN", "CHALLENGE", 1, Action.EXTEND_TIME),
    ],
)
def test_each_bot_role_uses_the_shared_ability_rules(
    game, monkeypatch, bot_role, phase, round_number, action
):
    class PredictableRandom(Random):
        def random(self):
            return 0.4

    monkeypatch.setattr(bots, "Random", PredictableRandom)
    player = seat(game, bot_role)
    viewer = next(p for p in game.players if p != player)
    if bot_role == "HACKER":
        game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.HIDE_CLUE)
    to_phase(game, phase, round_number)
    with game.engine.repository.transaction() as tx:
        tx.get_room(game.code, lock="exclusive")
        tx.connection.execute(
            "UPDATE sessions SET mode = 'PUBLIC' WHERE id = %s", (player.session_id,)
        )
        tx.connection.execute(
            "UPDATE players SET is_bot = true WHERE id = %s", (player.player_id,)
        )
        if bot_role == "CIVILIAN":
            tx.record_attempt(
                str(uuid4()),
                player.session_id,
                player.player_id,
                "CM01",
                "Earlier attempt",
                False,
            )
    game.engine.bot_challenges = game.challenges
    game.clock.advance(
        {"MAFIA": 10, "DETECTIVE": 35, "HACKER": 24, "CIVILIAN": 108}[bot_role]
    )
    game.snap(viewer)
    game.snap(viewer)
    with game.engine.repository.transaction() as tx:
        if bot_role == "MAFIA":
            assert len(tx.sabotage_history(player.session_id)) == 1
            return
        result = tx.ability_use(player.session_id, player.player_id)
        assert result.action == action
        if bot_role == "DETECTIVE":
            assert result.target_is_mafia == (result.target_id == game.mafia.player_id)
        if bot_role == "CIVILIAN":
            assert result.seconds_added == 15
