"""Challenge decks (migration 012): Gabriella's Data Lab deck next to the standard deck.

Real PostgreSQL throughout: seeding, deck selection, a full Data Lab match through the
round engine (sabotage, role abilities, penalties, escape, results), deck isolation, the
production release check and the guarded upgrade.
"""

import json
from uuid import uuid4

import psycopg
import pytest

from backend.app.challenges import ChallengeService
from backend.app.challenges.postgres import PostgresChallengeRepository
from backend.app.db.migrations import current_version, migrate
from backend.app.db.production import upgrade_to_012
from backend.app.db.seeds import (
    check_release_challenges,
    load_challenges,
    public_challenges,
    seed_challenges,
    seed_deck,
)
from backend.app.decks import DATA_LAB, DECK_FILES, STANDARD
from backend.app.game.postgres import PostgresGameRepository
from backend.app.game.role_abilities import AbilityAction as Action
from backend.app.game.service import GameService
from backend.app.matches import MatchRepository
from backend.app.results import ResultsService
from backend.app.sabotage import SabotageAction
from backend.app.sessions import SessionService
from backend.app.sessions.postgres import PostgresRepository
from backend.tests.test_game_engine import Clock, bearer, error_of, to_phase
from backend.tests.test_release_readiness import synthetic_release_file

pytestmark = pytest.mark.postgres

LAB = {row["id"]: row for row in load_challenges(DECK_FILES[DATA_LAB])}
LAB_ANSWERS = {cid: row["answer_key"]["accepted"][0] for cid, row in LAB.items()}


def deck_counts(database):
    with database.connect() as connection:
        return {
            row["deck"]: row["count"]
            for row in connection.execute(
                "SELECT deck, count(*) AS count FROM challenges GROUP BY deck"
            )
        }


# ---- storage -------------------------------------------------------------------


def test_both_decks_are_stored_side_by_side_and_seeding_is_repeatable(pg_database):
    assert current_version(pg_database) == 12
    assert seed_challenges(pg_database) == 10
    assert seed_deck(pg_database, DATA_LAB) == 10
    assert seed_deck(pg_database, DATA_LAB) == 0
    assert seed_challenges(pg_database) == 0
    assert deck_counts(pg_database) == {STANDARD: 10, DATA_LAB: 10}
    assert [row["id"] for row in public_challenges(pg_database)] == [
        row["id"] for row in public_challenges(pg_database, STANDARD)
    ]
    assert {row["id"] for row in public_challenges(pg_database, DATA_LAB)} == set(LAB)
    for deck in (STANDARD, DATA_LAB):
        assert all(
            "answer_key" not in row for row in public_challenges(pg_database, deck)
        )


def test_seeding_never_overwrites_a_changed_challenge(pg_database):
    seed_deck(pg_database, DATA_LAB)
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE challenges SET prompt = 'Edited by hand' WHERE id = 'DL01'"
        )
    with pytest.raises(RuntimeError, match="immutable seed"):
        seed_deck(pg_database, DATA_LAB)
    with pg_database.connect() as connection:
        assert (
            connection.execute(
                "SELECT prompt FROM challenges WHERE id = 'DL01'"
            ).fetchone()["prompt"]
            == "Edited by hand"
        )
    with pytest.raises(ValueError, match="Unknown challenge deck"):
        seed_deck(pg_database, "ROGUE")


# ---- choosing a deck -----------------------------------------------------------


def test_hosts_can_choose_only_a_seeded_deck(pg_client, pg_database):
    seed_challenges(pg_database)
    decks = pg_client.get("/api/challenge-decks")
    assert decks.status_code == 200
    assert [d["id"] for d in decks.json()["decks"]] == [STANDARD]

    refused = pg_client.post(
        "/api/sessions", json={"display_name": "Host", "challenge_deck": DATA_LAB}
    )
    assert refused.status_code == 409
    assert refused.json()["error"]["code"] == "DECK_UNAVAILABLE"
    unknown = pg_client.post(
        "/api/sessions", json={"display_name": "Host", "challenge_deck": "ROGUE"}
    )
    assert unknown.status_code == 422
    with pg_database.connect() as connection:
        assert (
            connection.execute("SELECT count(*) AS n FROM sessions").fetchone()["n"]
            == 0
        )

    seed_deck(pg_database, DATA_LAB)
    listed = pg_client.get("/api/challenge-decks").json()["decks"]
    assert [(d["id"], d["name"]) for d in listed] == [
        (STANDARD, "Classic"),
        (DATA_LAB, "Data Lab"),
    ]
    assert "accepted" not in json.dumps(listed)

    host = pg_client.post(
        "/api/sessions", json={"display_name": "Host", "challenge_deck": DATA_LAB}
    )
    assert host.status_code == 201
    code = host.json()["room_code"]
    guest = pg_client.post(
        f"/api/sessions/{code}/join", json={"display_name": "Guest"}
    ).json()
    for player in (host.json(), guest):
        lobby = pg_client.get(
            f"/api/sessions/{code}",
            headers={"Authorization": f"Bearer {player['player_token']}"},
        ).json()
        assert (lobby["challenge_deck"], lobby["challenge_deck_name"]) == (
            DATA_LAB,
            "Data Lab",
        )
    # A host who does not choose gets the original deck.
    default = pg_client.post("/api/sessions", json={"display_name": "Other"}).json()
    lobby = pg_client.get(
        f"/api/sessions/{default['room_code']}",
        headers={"Authorization": f"Bearer {default['player_token']}"},
    ).json()
    assert lobby["challenge_deck"] == STANDARD


# ---- a whole Data Lab match ------------------------------------------------------


@pytest.fixture
def lab_game(pg_database):
    seed_challenges(pg_database)
    seed_deck(pg_database, DATA_LAB)
    clock = Clock()
    sessions = SessionService(PostgresRepository(pg_database))
    engine = GameService(PostgresGameRepository(pg_database), clock=clock)
    challenges = ChallengeService(PostgresChallengeRepository(pg_database), clock=clock)
    host = sessions.create("Host", challenge_deck=DATA_LAB)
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


def seat(game, role):
    return next(p for p in game.players if game.roles[p.player_id] == role)


def use(game, player, action, target=None):
    return game.engine.use_role_ability(
        game.code,
        bearer(player),
        game.snap(player).round,
        action,
        str(uuid4()),
        target,
    )


def answer(game, player, cid, text):
    return game.challenges.answer(game.code, bearer(player), cid, text)


def test_a_full_data_lab_match_ends_in_a_team_escape(lab_game):
    game = lab_game
    hacker, civilian = seat(game, "HACKER"), seat(game, "CIVILIAN")

    # Round 1: the Mafia hides the escape clue; the Hacker recovers it.
    game.snap()
    game.engine.sabotage(game.code, bearer(game.mafia), 1, SabotageAction.HIDE_CLUE)
    to_phase(game, "CHALLENGE", 1)
    boards = [game.challenges.board(game.code, bearer(p)) for p in game.players]
    assert len({json.dumps(b["challenges"], sort_keys=True) for b in boards}) == 1
    coding, escape = boards[0]["challenges"]
    assert (coding["challenge_id"], escape["challenge_id"]) == ("DL01", "DL02")
    assert (
        coding["answer_type"] == "NUMBER"
        and coding["code"] == LAB["DL01"]["answer_key"]["code"]
    )
    assert escape["answer_type"] == "CHOICE" and len(escape["options"]) == 4
    assert "hidden by a sabotage" in escape["prompt"] and escape["hint"] is None
    for board in boards:
        text = json.dumps(board)
        assert "accepted" not in text and "answer_key" not in text
        assert all(
            c["correct_answer"] is None and c["explanation"] is None
            for c in board["challenges"]
        )
    game.clock.advance(2)
    use(game, hacker, Action.RECOVER_CLUE)
    recovered = game.challenges.board(game.code, bearer(civilian))["challenges"][1]
    assert recovered["prompt"] == LAB["DL02"]["prompt"] and recovered["hint"]

    # Wrong format: refused without a try or penalty. Wrong number: normal penalty.
    before = game.snap().seconds_remaining
    assert error_of(lambda: answer(game, civilian, "DL01", "six")) == (
        422,
        "INVALID_ANSWER",
    )
    assert game.snap().seconds_remaining == before
    wrong = answer(game, civilian, "DL01", "5")
    assert wrong["correct"] is False and wrong["penalty_seconds"] == 15
    assert game.snap().seconds_remaining == before - 15
    # The standard deck's challenges are not part of this room.
    assert error_of(lambda: answer(game, civilian, "CM01", "12")) == (
        404,
        "CHALLENGE_NOT_FOUND",
    )
    assert answer(game, game.town[0], "DL01", "6.0")["correct"] is True
    assert answer(game, game.town[1], "DL02", "b")["correct"] is True
    assert game.snap().phase.value == "DISCUSSION"  # both solved: closes early

    # Round 2: the Civilian's emergency support adds time; both solved.
    to_phase(game, "CHALLENGE", 2)
    assert use(game, civilian, Action.EXTEND_TIME).seconds_added == 15
    for cid in ("DL03", "DL04"):
        assert answer(game, game.town[2], cid, LAB_ANSWERS[cid])["correct"] is True

    # Round 3: the Detective investigates during discussion.
    to_phase(game, "CHALLENGE", 3)
    for cid in ("DL05", "DL06"):
        assert answer(game, game.mafia, cid, LAB_ANSWERS[cid])["correct"] is True
    to_phase(game, "DISCUSSION", 3)
    use(game, seat(game, "DETECTIVE"), Action.INVESTIGATE, game.mafia.player_id)

    # Round 4: the seventh and eighth solves escape.
    to_phase(game, "CHALLENGE", 4)
    assert answer(game, game.town[0], "DL07", "A")["solved_count"] == 7
    final = answer(game, game.town[1], "DL08", "d")
    assert final["solved_count"] == 8
    assert (final["phase"], final["winner"]) == ("GAME_OVER", "NON_MAFIA")

    results = ResultsService(
        PostgresRepository(game.db), MatchRepository(game.db)
    ).results(game.code, bearer(game.players[0]))
    assert (results.winner.value, results.reason.value) == ("NON_MAFIA", "ESCAPED")
    assert (results.solved_count, results.final_round) == (8, 4)
    with game.db.connect() as connection:
        assert {
            row["challenge_id"]
            for row in connection.execute(
                "SELECT challenge_id FROM challenge_completions"
            )
        } == {f"DL{n:02}" for n in range(1, 9)}


def test_a_standard_room_is_unchanged_next_to_the_data_lab_deck(lab_game):
    game = lab_game
    host = game.sessions.create("Classic host")
    players = [host] + [
        game.sessions.join(host.room_code, f"Classic {i}") for i in range(3)
    ]
    game.sessions.start(host.room_code, bearer(host))
    with game.db.connect() as connection:
        connection.execute(
            "UPDATE sessions SET phase = 'CHALLENGE' WHERE room_code = %s",
            (host.room_code,),
        )
    board = game.challenges.board(host.room_code, bearer(players[1]))
    assert [c["challenge_id"] for c in board["challenges"]] == ["CM01", "CM02"]
    assert all(
        c["answer_type"] == "TEXT" and c["options"] is None for c in board["challenges"]
    )
    assert game.challenges.answer(host.room_code, bearer(players[1]), "CM01", "12")[
        "correct"
    ]
    assert error_of(
        lambda: game.challenges.answer(host.room_code, bearer(players[2]), "DL02", "B")
    ) == (404, "CHALLENGE_NOT_FOUND")


# ---- production safeguards ------------------------------------------------------


def test_release_check_accepts_only_the_reviewed_deck(pg_database, tmp_path):
    release, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=release)
    check_release_challenges(pg_database, release)
    seed_deck(pg_database, DATA_LAB)
    check_release_challenges(pg_database, release)

    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE challenges SET prompt = 'Tampered' WHERE id = 'DL03'"
        )
    with pytest.raises(RuntimeError):
        check_release_challenges(pg_database, release)
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE challenges SET prompt = %s WHERE id = 'DL03'",
            (LAB["DL03"]["prompt"],),
        )
        connection.execute("INSERT INTO challenge_decks (id) VALUES ('ROGUE')")
    with pytest.raises(RuntimeError, match="Unknown challenge deck"):
        check_release_challenges(pg_database, release)


def test_guarded_upgrade_to_012_keeps_every_record(
    pg_database, pg_service, pg_full_room, tmp_path
):
    release, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=release)
    host, _ = pg_full_room
    pg_service.start(host.room_code, bearer(host))
    assert migrate(pg_database, down=True) == [12]
    with pg_database.connect() as connection:
        database_name = connection.info.dbname
        connection.execute(
            "UPDATE sessions SET started_at = now() - interval '1 hour', "
            "phase_started_at = now() - interval '1 hour'"
        )
        connection.execute(
            "UPDATE players SET last_seen_at = now() - interval '1 hour'"
        )

    report = upgrade_to_012(pg_database, release, expected_database=database_name)
    assert report["schema_version"] == current_version(pg_database) == 12
    assert report["before"] == report["after"]
    assert report["after"]["challenges"] == 10 and report["after"]["sessions"] == 1
    with pg_database.connect() as connection:
        assert connection.execute("SELECT challenge_deck FROM sessions").fetchone() == {
            "challenge_deck": STANDARD
        }
    check_release_challenges(pg_database, release)


def test_downgrade_keeps_rooms_that_played_another_deck(pg_database):
    seed_challenges(pg_database)
    seed_deck(pg_database, DATA_LAB)
    sessions = SessionService(PostgresRepository(pg_database))
    sessions.create("Host", challenge_deck=DATA_LAB)
    with pytest.raises(psycopg.errors.RaiseException, match="cannot retain"):
        migrate(pg_database, down=True)
    assert current_version(pg_database) == 12
    assert deck_counts(pg_database) == {STANDARD: 10, DATA_LAB: 10}


def test_downgrade_removes_an_unplayed_deck_only(pg_database):
    seed_challenges(pg_database)
    seed_deck(pg_database, DATA_LAB)
    SessionService(PostgresRepository(pg_database)).create("Host")
    assert migrate(pg_database, down=True) == [12]
    with pg_database.connect() as connection:
        assert (
            connection.execute(
                "SELECT count(*) AS n FROM challenges WHERE id LIKE 'CM%'"
            ).fetchone()["n"]
            == 10
        )
        assert (
            connection.execute(
                "SELECT count(*) AS n FROM challenges WHERE id LIKE 'DL%'"
            ).fetchone()["n"]
            == 0
        )
        assert (
            connection.execute("SELECT count(*) AS n FROM sessions").fetchone()["n"]
            == 1
        )
    assert migrate(pg_database) == [12]
    assert seed_deck(pg_database, DATA_LAB) == 10
