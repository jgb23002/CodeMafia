"""Room chat, Skip Discussion, abstentions and solve notifications on real PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest

from backend.app.db.migrations import migrate
from backend.app.db.seeds import seed_challenges
from backend.app.game.chat import MAX_MESSAGE_LENGTH, clean_message
from backend.app.game.rules import resolve_votes
from backend.app.sessions.service import SessionError
from backend.tests.test_game_engine import (  # noqa: F401  (game is a fixture)
    ANSWERS,
    bearer,
    error_of,
    game,
    to_phase,
)


def say(g, player, text, client_id=None):
    return g.engine.send_chat(g.code, bearer(player), client_id or str(uuid4()), text)


def read(g, player, after=0):
    return g.engine.chat_messages(g.code, bearer(player), after).messages


def ready(g, player, round_number=1, value=True):
    return g.engine.discussion_ready(g.code, bearer(player), round_number, value)


def vote(g, voter, target, round_number):
    return g.engine.vote(
        g.code, bearer(voter), round_number, target.player_id if target else None
    )


# ---- message rules ---------------------------------------------------------


def test_clean_message_keeps_plain_text_and_rejects_unusable_input():
    assert clean_message("  hello \n\t there  ") == "hello there"
    assert clean_message("<b>hi</b> & bye") == "<b>hi</b> & bye"
    family = "👩‍👧 नमस्ते"
    assert clean_message(family) == family
    assert clean_message("abc‮def\u0000") == "abcdef"
    assert clean_message("x" * MAX_MESSAGE_LENGTH) == "x" * MAX_MESSAGE_LENGTH
    for bad in ("", "  \n ", "​‍", "\u0000", "\ud800", "x" * 301):
        assert clean_message(bad) is None


def test_abstentions_never_count_for_anyone_or_lower_the_threshold():
    active = {"a", "b", "c", "d"}
    two_votes = {"a": "d", "b": "d", "c": None, "d": None}
    assert resolve_votes(3, two_votes, active).eliminated_player_id is None
    assert resolve_votes(3, two_votes, active).votes_cast == 2
    three_votes = {"a": "d", "b": "d", "c": "d", "d": None}
    assert resolve_votes(3, three_votes, active).eliminated_player_id == "d"
    assert resolve_votes(5, dict.fromkeys(active), active).votes_cast == 0


# ---- chat ------------------------------------------------------------------


@pytest.mark.postgres
def test_chat_reaches_the_room_in_order_and_survives_phases_and_rounds(game):  # noqa: F811
    first, second = game.players[:2]
    assert game.snap().chat_last_id == 0
    sent = say(game, first, "hello")
    reply = say(game, second, "hi")
    assert sent.display_name == "Host" and sent.player_id == first.player_id
    for player in game.players:
        assert [m.text for m in read(game, player)] == ["hello", "hi"]
        assert game.snap(player).chat_last_id == reply.message_id
    assert [m.text for m in read(game, first, sent.message_id)] == ["hi"]
    for phase in ("CHALLENGE", "DISCUSSION", "VOTING", "ROUND_RESULTS"):
        to_phase(game, phase)
        say(game, first, phase)
    to_phase(game, "SABOTAGE", 2)
    say(game, first, "round two")
    assert [m.text for m in read(game, second)] == [
        "hello",
        "hi",
        "CHALLENGE",
        "DISCUSSION",
        "VOTING",
        "ROUND_RESULTS",
        "round two",
    ]


@pytest.mark.postgres
def test_chat_is_isolated_per_room_even_in_the_lobby(game):  # noqa: F811
    say(game, game.players[0], "private to this room")
    other = game.sessions.create("Other host")
    assert error_of(lambda: read(game, other)) == (403, "NOT_ROOM_MEMBER")
    assert error_of(lambda: say(game, other, "let me in")) == (403, "NOT_ROOM_MEMBER")
    waiting = lambda: game.engine.chat_messages(other.room_code, bearer(other), 0)  # noqa: E731
    assert waiting().messages == []
    lobby_message = game.engine.send_chat(
        other.room_code, bearer(other), str(uuid4()), "waiting"
    )
    for i in range(3):
        game.sessions.join(other.room_code, f"Other {i}")
    game.sessions.start(other.room_code, bearer(other))
    assert waiting().messages == [lobby_message]
    assert (
        game.engine.snapshot(other.room_code, bearer(other)).chat_last_id
        == lobby_message.message_id
    )
    game.engine.send_chat(other.room_code, bearer(other), str(uuid4()), "other room")
    assert [m.text for m in read(game, game.players[0])] == ["private to this room"]
    assert error_of(lambda: game.engine.chat_messages(game.code, None, 0))[0] == 401


@pytest.mark.postgres
def test_chat_retries_are_sent_once_and_floods_are_limited_per_player(game):  # noqa: F811
    host, guest = game.players[:2]
    client_id = str(uuid4())
    first = say(game, host, "only once", client_id)
    assert say(game, host, "only once", client_id) == first
    for i in range(4):
        say(game, host, f"message {i}")
    assert error_of(lambda: say(game, host, "flood")) == (429, "CHAT_RATE_LIMITED")
    # A retry of a delivered message still succeeds, and others are unaffected.
    assert say(game, host, "only once", client_id) == first
    say(game, guest, "still fine")
    game.clock.advance(11)
    say(game, host, "after the window")
    assert len(read(game, guest)) == 7
    assert error_of(lambda: say(game, host, "   ")) == (422, "INVALID_MESSAGE")


@pytest.mark.postgres
def test_simultaneous_messages_are_all_delivered_to_a_cursor_reader(game):  # noqa: F811
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda i: say(game, game.players[i % 4], f"m{i}"), range(16)))
    cursor, seen = 0, []
    while page := read(game, game.players[0], cursor):
        seen += [m.text for m in page]
        cursor = page[-1].message_id
    assert sorted(seen) == sorted(f"m{i}" for i in range(16))


@pytest.mark.postgres
def test_eliminated_players_read_but_cannot_chat_or_skip(game):  # noqa: F811
    target = game.town[0]
    to_phase(game, "VOTING", 3)
    for voter in game.players:
        if voter is not target:
            vote(game, voter, target, 3)
    vote(game, target, None, 3)
    assert not game.snap(target).me.is_active
    assert error_of(lambda: say(game, target, "boo")) == (403, "PLAYER_ELIMINATED")
    say(game, game.mafia, "goodbye")
    assert [m.text for m in read(game, target)] == ["goodbye"]
    to_phase(game, "DISCUSSION", 4)
    assert error_of(lambda: ready(game, target, 4)) == (403, "PLAYER_ELIMINATED")
    assert game.snap().discussion.eligible_players == 3


# ---- skip discussion -------------------------------------------------------


@pytest.mark.postgres
def test_discussion_ends_only_when_every_active_player_is_ready(game):  # noqa: F811
    assert error_of(lambda: ready(game, game.players[0])) == (409, "WRONG_PHASE")
    assert game.snap().discussion is None
    to_phase(game, "DISCUSSION")
    for count, player in enumerate(game.players[:3], start=1):
        assert ready(game, player).phase.value == "DISCUSSION"
        ready(game, player)  # Repeating it changes nothing.
        status = game.snap(player).discussion
        assert (status.ready_count, status.eligible_players) == (count, 4)
        assert status.is_ready
    assert not game.snap(game.players[3]).discussion.is_ready
    ready(game, game.players[0], value=False)
    assert ready(game, game.players[3]).phase.value == "DISCUSSION"
    game.clock.advance(5)
    assert ready(game, game.players[0]).phase.value == "VOTING"
    snap = game.snap()
    assert (snap.seconds_remaining, snap.discussion) == (30, None)
    assert error_of(lambda: ready(game, game.players[0])) == (409, "WRONG_PHASE")
    # The next round starts with nobody ready, and an old tab cannot act on it.
    to_phase(game, "DISCUSSION", 2)
    assert game.snap().discussion.ready_count == 0
    assert error_of(lambda: ready(game, game.players[0], 1)) == (409, "STALE_STATE")


@pytest.mark.postgres
def test_discussion_timer_still_applies_when_someone_is_not_ready(game):  # noqa: F811
    to_phase(game, "DISCUSSION")
    for player in game.players[:3]:
        ready(game, player)
    game.clock.advance(60)
    assert game.snap().phase.value == "VOTING"


@pytest.mark.postgres
def test_simultaneous_ready_confirmations_advance_exactly_once(game):  # noqa: F811
    to_phase(game, "DISCUSSION")
    with ThreadPoolExecutor(4) as pool:
        phases = list(pool.map(lambda p: ready(game, p).phase.value, game.players))
    assert sorted(phases) == ["DISCUSSION"] * 3 + ["VOTING"]
    assert (game.snap().phase.value, game.snap().round) == ("VOTING", 1)


@pytest.mark.postgres
def test_bots_do_not_hold_up_the_discussion(game):  # noqa: F811
    with game.db.connect() as connection:
        connection.execute(
            "UPDATE players SET is_bot = true WHERE id = ANY(%s::uuid[])",
            ([p.player_id for p in game.players[2:]],),
        )
    to_phase(game, "DISCUSSION")
    assert game.snap().discussion.eligible_players == 2
    ready(game, game.players[0])
    assert ready(game, game.players[1]).phase.value == "VOTING"


# ---- abstaining ------------------------------------------------------------


@pytest.mark.postgres
def test_abstentions_complete_voting_without_eliminating(game):  # noqa: F811
    to_phase(game, "VOTING", 3)
    target = game.town[0]
    others = [p for p in game.players if p is not target]
    vote(game, others[0], target, 3)
    vote(game, others[1], None, 3)
    mine = game.snap(others[1]).voting
    assert (mine.has_voted, mine.my_vote) == (True, None)
    assert (mine.votes_cast, mine.eligible_voters, mine.threshold) == (2, 4, 3)
    assert game.snap(others[0]).voting.my_vote == target.player_id
    assert error_of(lambda: vote(game, others[1], None, 3)) == (409, "DUPLICATE_VOTE")
    assert error_of(lambda: vote(game, others[1], target, 3)) == (409, "DUPLICATE_VOTE")
    vote(game, others[2], target, 3)
    # Two of the two non-abstaining votes is still short of three of four players.
    assert vote(game, target, None, 3).phase.value == "ROUND_RESULTS"
    outcome = game.snap().last_round
    assert (outcome.votes_cast, outcome.abstentions) == (2, 2)
    assert outcome.eliminated_player_id is None
    assert all(p.is_active for p in game.snap().players)


@pytest.mark.postgres
def test_everyone_abstaining_closes_a_suspicion_vote(game):  # noqa: F811
    assert error_of(lambda: vote(game, game.players[0], None, 1)) == (
        409,
        "WRONG_PHASE",
    )
    to_phase(game, "VOTING", 1)
    for player in game.players:
        result = vote(game, player, None, 1)
    assert result.phase.value == "ROUND_RESULTS"
    assert game.snap().last_round.abstentions == 4


# ---- solve notifications ---------------------------------------------------


@pytest.mark.postgres
def test_a_contested_solve_is_published_and_counted_exactly_once(game):  # noqa: F811
    to_phase(game, "CHALLENGE")

    def answer(player):
        try:
            return game.challenges.answer(
                game.code, bearer(player), "CM01", ANSWERS["CM01"], 1
            )["correct"]
        except SessionError as error:
            return error.code

    assert not game.snap().solves
    game.challenges.answer(game.code, bearer(game.players[0]), "CM01", "wrong", 1)
    assert not game.snap().solves
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(answer, game.players))
    assert results.count(True) == 1 and results.count("CHALLENGE_RESOLVED") == 3
    winner = game.players[results.index(True)]
    for player in game.players:
        snap = game.snap(player)
        assert snap.solved_count == 1
        assert [s.model_dump() for s in snap.solves] == [
            {"challenge_id": "CM01", "player_id": winner.player_id, "points": 10}
        ]


# ---- migration and transport -----------------------------------------------


@pytest.mark.postgres
def test_migration_008_keeps_existing_votes_and_rolls_back(game):  # noqa: F811
    to_phase(game, "VOTING", 1)
    vote(game, game.players[0], game.players[1], 1)

    def votes():
        with game.db.connect() as connection:
            return connection.execute(
                "SELECT * FROM votes WHERE target_id IS NOT NULL ORDER BY voter_id"
            ).fetchall()

    before = votes()
    vote(game, game.players[1], None, 1)
    say(game, game.players[0], "hello")
    assert migrate(game.db, down=True) == [12]
    assert migrate(game.db, down=True) == [11]
    assert migrate(game.db, down=True) == [10]
    assert migrate(game.db, down=True) == [9]
    assert migrate(game.db, down=True) == [8]
    assert votes() == before
    assert migrate(game.db) == [8, 9, 10, 11, 12]
    assert votes() == before
    assert game.snap().chat_last_id == 0


@pytest.mark.postgres
def test_http_contract_for_chat_ready_and_abstain(
    pg_client, pg_database, pg_service, pg_full_room
):
    seed_challenges(pg_database)
    host, players = pg_full_room
    pg_service.start(host.room_code, bearer(host))
    base = f"/api/sessions/{host.room_code}"
    auth = {"Authorization": bearer(host)}
    body = {"client_id": str(uuid4()), "text": "hello"}
    sent = pg_client.post(base + "/chat", json=body, headers=auth)
    assert sent.status_code == 201
    assert set(sent.json()) == {
        "message_id",
        "player_id",
        "display_name",
        "avatar_id",
        "is_bot",
        "text",
        "sent_at",
    }
    history = pg_client.get(base + "/chat", headers=auth)
    assert history.json()["messages"] == [sent.json()]
    assert history.json()["can_send"] and history.json()["voice_enabled"]
    assert len(history.json()["players"]) == 4
    assert all("role" not in p for p in history.json()["players"])
    assert history.headers["cache-control"] == "no-store"
    assert host.player_token not in history.text
    assert pg_client.get(base + "/chat").status_code == 401
    for bad in (
        {**body, "text": ""},
        {**body, "text": "x" * 301},
        {**body, "text": 5},
        {**body, "client_id": "nope"},
        {**body, "player_id": players[1].player_id},
        {"text": "hello"},
    ):
        assert pg_client.post(base + "/chat", json=bad, headers=auth).status_code == 422
    for bad_cursor in ("-1", "x", str(2**63)):
        assert (
            pg_client.get(f"{base}/chat?after={bad_cursor}", headers=auth).status_code
            == 422
        )
    # A ballot names a candidate or abstains explicitly: never both, never neither.
    for bad in (
        {"round": 1},
        {"round": 1, "candidate_player_id": None},
        {"round": 1, "candidate_player_id": players[1].player_id, "abstain": True},
    ):
        response = pg_client.post(base + "/votes", json=bad, headers=auth)
        assert (response.status_code, response.json()["error"]["code"]) == (
            422,
            "INVALID_REQUEST",
        )
    early = pg_client.post(
        base + "/votes", json={"round": 1, "abstain": True}, headers=auth
    )
    assert early.json()["error"]["code"] == "WRONG_PHASE"
    early = pg_client.post(
        base + "/discussion/ready", json={"round": 1, "ready": True}, headers=auth
    )
    assert early.json()["error"]["code"] == "WRONG_PHASE"
