import json
from dataclasses import replace
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.db.__main__ import main as database_command
from backend.app.db.cleanup import cleanup_completed
from backend.app.db.migrations import current_version, migrate
from backend.app.db.production import (
    UpgradeRefused,
    upgrade_to_008,
    upgrade_to_009,
    upgrade_to_010,
    upgrade_to_011,
    verify_neon_target,
)
from backend.app.db.seeds import (
    SEED_FILE,
    check_release_challenges,
    load_challenges,
    seed_challenges,
)
from backend.app.main import create_app
from backend.app.matches import MatchRepository, MatchResult, Winner, WinReason
from backend.app.sessions.service import SessionService

pytestmark = pytest.mark.postgres


def synthetic_release_file(path):
    rows = load_challenges()
    for row in rows:
        row["prompt"] = f"Synthetic verification prompt for {row['id']}"
        row["answer_key"] = {"accepted": [uuid4().hex]}
    seed = path / "isolated-test-content.json"
    seed.write_text(json.dumps({"schema_version": 1, "challenges": rows}))
    return seed, rows


def test_private_seed_is_required_and_pinned_to_the_database(
    pg_database, tmp_path, monkeypatch
):
    monkeypatch.setenv("CODEMAFIA_ENV", "production")
    monkeypatch.setenv("CODEMAFIA_DATABASE_URL", pg_database.url)
    monkeypatch.delenv("CODEMAFIA_RELEASE_CHALLENGES_FILE", raising=False)
    with pytest.raises(ValueError, match="private challenge file"):
        Settings.from_env()
    monkeypatch.setenv("CODEMAFIA_RELEASE_CHALLENGES_FILE", str(SEED_FILE))
    with pytest.raises(RuntimeError, match="private release challenge file is invalid"):
        seed_challenges(
            pg_database, release_file=Settings.from_env().release_challenges_file
        )

    seed, rows = synthetic_release_file(tmp_path)
    monkeypatch.setenv("CODEMAFIA_RELEASE_CHALLENGES_FILE", str(seed))
    settings = Settings.from_env()
    with pytest.raises(RuntimeError, match="Seed the approved private release set"):
        check_release_challenges(pg_database, seed)
    assert seed_challenges(pg_database, release_file=seed) == 10
    assert seed_challenges(pg_database, release_file=seed) == 0
    app = create_app(settings, database=pg_database)
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        host = client.post("/api/sessions", json={"display_name": "Host"}).json()
        room = f"/api/sessions/{host['room_code']}"
        for i in range(3):
            assert (
                client.post(
                    room + "/join", json={"display_name": f"Guest {i}"}
                ).status_code
                == 201
            )
        auth = {"Authorization": f"Bearer {host['player_token']}"}
        assert client.post(room + "/start", headers=auth, json={}).status_code == 200
        with pg_database.connect() as connection:
            connection.execute(
                "UPDATE sessions SET phase = 'CHALLENGE' WHERE id = %s",
                (host["session_id"],),
            )
        board = client.get(room + "/challenges", headers=auth)
        assert board.status_code == 200
        assert all(
            "Synthetic verification prompt" in c["prompt"]
            for c in board.json()["challenges"]
        )
        game = client.get(room + "/game", headers=auth).json()
        assert all("role" not in player for player in game["players"])
        assert client.get(room + "/results", headers=auth).status_code == 409
        assert all(row["answer_key"]["accepted"][0] not in board.text for row in rows)


def test_neon_target_requires_the_exact_direct_production_endpoint():
    host = "ep-test.us-east-2.aws.neon.tech"
    uri = f"postgresql://owner@{host}/codemafia?sslmode=require"
    verify_neon_target(uri, host)
    for other in (
        uri.replace("ep-test", "ep-different"),
        uri.replace("ep-test.", "ep-test-pooler."),
        uri.replace("/codemafia", "/other"),
        uri.replace("sslmode=require", "sslmode=disable"),
        uri + "&hostaddr=127.0.0.1",
    ):
        with pytest.raises(ValueError, match="direct TLS"):
            verify_neon_target(other, host)


def test_guarded_upgrade_008_preserves_results_and_rejects_unsafe_state(
    pg_database, pg_service, pg_full_room, tmp_path
):
    seed, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=seed)
    host, _ = pg_full_room
    pg_service.start(host.room_code, f"Bearer {host.player_token}")
    with pg_database.connect() as connection:
        database_name = connection.info.dbname

    def run():
        return upgrade_to_008(pg_database, seed, expected_database=database_name)

    assert migrate(pg_database, down=True) == [12]

    assert migrate(pg_database, down=True) == [11]
    assert migrate(pg_database, down=True) == [10]
    assert migrate(pg_database, down=True) == [9]
    assert migrate(pg_database, down=True) == [8]
    with pytest.raises(RuntimeError, match="active games"):
        run()
    assert current_version(pg_database) == 7
    with pg_database.connect() as connection:
        connection.execute("UPDATE sessions SET started_at = now() - interval '1 day'")
        connection.execute(
            "UPDATE players SET last_seen_at = now() WHERE id = %s", (host.player_id,)
        )
    with pytest.raises(RuntimeError, match="active games"):
        run()
    with pg_database.connect() as connection:
        connection.execute(
            "INSERT INTO votes (session_id, round, voter_id, target_id) "
            "SELECT session_id, 1, min(id::text)::uuid, max(id::text)::uuid FROM players "
            "GROUP BY session_id"
        )
        connection.execute(
            "INSERT INTO challenge_completions (session_id, challenge_id, completed_by) "
            "SELECT id, 'CM01', host_player_id FROM sessions"
        )
    repository = MatchRepository(pg_database)
    repository.record_result(
        MatchResult(host.session_id, Winner.MAFIA, WinReason.MAFIA_PARITY, 1, 1)
    )
    original = repository.read_result(host.session_id)
    with pg_database.connect():
        with pytest.raises(RuntimeError, match="other clients"):
            run()
    report = run()
    assert (
        report["before"]
        == report["after"]
        == {
            "sessions": 1,
            "players": 4,
            "role_assignments": 4,
            "votes": 1,
            "challenge_completions": 1,
            "results": 1,
            "final_scores": 4,
            "challenges": 10,
        }
    )
    assert report["schema_version"] == current_version(pg_database) == 8
    assert repository.read_result(host.session_id) == original
    check_release_challenges(pg_database, seed)


def test_guarded_upgrade_008_preserves_an_abandoned_match(
    pg_database, pg_service, pg_full_room, tmp_path
):
    seed, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=seed)
    host, _ = pg_full_room
    pg_service.start(host.room_code, f"Bearer {host.player_token}")
    assert migrate(pg_database, down=True) == [12]
    assert migrate(pg_database, down=True) == [11]
    assert migrate(pg_database, down=True) == [10]
    assert migrate(pg_database, down=True) == [9]
    assert migrate(pg_database, down=True) == [8]
    with pg_database.connect() as connection:
        database_name = connection.info.dbname
        connection.execute("UPDATE sessions SET started_at = now() - interval '1 day'")
        before = connection.execute("SELECT * FROM sessions").fetchall()
    report = upgrade_to_008(pg_database, seed, expected_database=database_name)
    assert report["schema_version"] == 8
    with pg_database.connect() as connection:
        assert connection.execute("SELECT * FROM sessions").fetchall() == before
    with pytest.raises(UpgradeRefused, match="001 through 007"):
        upgrade_to_008(pg_database, seed, expected_database=database_name)


def test_upgrade_command_names_the_safeguard_without_credentials(
    monkeypatch, capsys, tmp_path
):
    seed, _ = synthetic_release_file(tmp_path)
    monkeypatch.setenv(
        "CODEMAFIA_DATABASE_URL",
        "postgresql://owner:hidden-password@ep-a-pooler.neon.tech/codemafia",
    )
    monkeypatch.setenv("CODEMAFIA_RELEASE_CHALLENGES_FILE", str(seed))
    monkeypatch.setattr(
        "sys.argv", ["db", "upgrade-production-008", "--neon-host", "ep-a.neon.tech"]
    )
    with pytest.raises(SystemExit) as stopped:
        database_command()
    assert stopped.value.code == 1
    message = capsys.readouterr().err
    assert "direct TLS connection" in message and "hidden-password" not in message


@pytest.mark.parametrize("previous_version", [7, 8])
def test_guarded_avatar_upgrade_preserves_saved_results_and_existing_chat(
    pg_database, pg_service, pg_full_room, tmp_path, previous_version
):
    seed, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=seed)
    host, _ = pg_full_room
    pg_service.start(host.room_code, f"Bearer {host.player_token}")
    repository = MatchRepository(pg_database)
    repository.record_result(
        MatchResult(host.session_id, Winner.MAFIA, WinReason.ROUND_LIMIT, 0, 1)
    )
    original = repository.read_result(host.session_id)
    assert migrate(pg_database, down=True) == [12]
    assert migrate(pg_database, down=True) == [11]
    assert migrate(pg_database, down=True) == [10]
    assert migrate(pg_database, down=True) == [9]
    if previous_version == 7:
        assert migrate(pg_database, down=True) == [8]
    with pg_database.connect() as connection:
        database_name = connection.info.dbname
        if previous_version == 8:
            connection.execute(
                "INSERT INTO chat_messages (session_id, player_id, client_id, body) VALUES (%s, %s, %s, %s)",
                (host.session_id, host.player_id, uuid4(), "Stored before upgrade"),
            )
            connection.execute(
                "INSERT INTO discussion_ready (session_id, round, player_id) VALUES (%s, 1, %s)",
                (host.session_id, host.player_id),
            )

    report = upgrade_to_009(pg_database, seed, expected_database=database_name)
    assert report["schema_version"] == current_version(pg_database) == 9
    assert report["before"] == report["after"]
    if previous_version == 8:
        assert (
            report["after"]["chat_messages"] == report["after"]["discussion_ready"] == 1
        )
    assert repository.read_result(host.session_id) == original
    with pg_database.connect() as connection:
        # Read at schema 009 directly: the current session adapter expects schema 012.
        avatars = connection.execute(
            "SELECT avatar_id FROM players WHERE session_id = %s", (host.session_id,)
        ).fetchall()
    assert avatars and all(row["avatar_id"] == "orbit" for row in avatars)
    check_release_challenges(pg_database, seed)


@pytest.mark.parametrize("starting_version", [7, 8, 9])
def test_role_upgrade_keeps_legacy_sabotage_results_and_avatars(
    pg_database, pg_service, pg_full_room, tmp_path, starting_version
):
    seed, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=seed)
    host, _ = pg_full_room
    pg_service.start(host.room_code, f"Bearer {host.player_token}")
    repository = MatchRepository(pg_database)
    repository.record_result(
        MatchResult(host.session_id, Winner.MAFIA, WinReason.ROUND_LIMIT, 0, 1)
    )
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE players SET avatar_id = 'pulse' WHERE id = %s", (host.player_id,)
        )
        connection.execute(
            """INSERT INTO sabotage_actions (session_id, round, action, actor_id)
               SELECT session_id, 1, 'REDUCE_TIME', player_id
               FROM role_assignments WHERE session_id = %s AND role = 'MAFIA'""",
            (host.session_id,),
        )
        database_name = connection.info.dbname
    original = repository.read_result(host.session_id)
    for version in range(12, starting_version, -1):
        assert migrate(pg_database, down=True) == [version]
    report = upgrade_to_010(pg_database, seed, expected_database=database_name)
    assert report["schema_version"] == current_version(pg_database) == 10
    assert report["before"] == report["after"]
    assert report["after"]["sabotage_actions"] == 1
    assert repository.read_result(host.session_id) == original
    check_release_challenges(pg_database, seed)
    with pg_database.connect() as connection:
        assert connection.execute(
            "SELECT avatar_id FROM players WHERE id = %s", (host.player_id,)
        ).fetchone()["avatar_id"] == ("pulse" if starting_version == 9 else "orbit")
        assert (
            connection.execute(
                "SELECT time_removed_seconds FROM sabotage_actions"
            ).fetchone()["time_removed_seconds"]
            is None
        )
        assert (
            connection.execute(
                "SELECT count(*) AS total FROM role_ability_uses"
            ).fetchone()["total"]
            == 0
        )


def test_cleanup_previews_and_removes_only_old_finished_rooms(
    pg_database, pg_service: SessionService
):
    seed_challenges(pg_database)
    finished = []
    for label in ("Old", "Recent", "Active"):
        host = pg_service.create(label)
        for i in range(3):
            pg_service.join(host.room_code, f"Guest {i}")
        pg_service.start(host.room_code, f"Bearer {host.player_token}")
        if label != "Active":
            MatchRepository(pg_database).record_result(
                MatchResult(host.session_id, Winner.MAFIA, WinReason.MAFIA_PARITY, 0, 1)
            )
            finished.append(host.session_id)
    waiting = pg_service.create("Waiting")
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET completed_at = %s WHERE id = %s",
            (datetime(2000, 1, 1, tzinfo=timezone.utc), finished[0]),
        )
        connection.execute(
            "INSERT INTO challenge_completions (session_id, challenge_id, completed_by) "
            "SELECT id, 'CM01', host_player_id FROM sessions WHERE id = %s",
            (finished[0],),
        )
        connection.execute(
            "INSERT INTO sabotage_actions (session_id, round, action, actor_id) "
            "SELECT session_id, 1, 'HIDE_CLUE', player_id FROM role_assignments "
            "WHERE session_id = %s AND role = 'MAFIA'",
            (finished[0],),
        )
    assert cleanup_completed(pg_database, 30) == 1
    assert MatchRepository(pg_database).read_result(finished[0]) is not None
    assert cleanup_completed(pg_database, 30, apply=True) == 1
    assert cleanup_completed(pg_database, 30, apply=True) == 0
    with pg_database.connect() as connection:
        assert {
            row["status"] for row in connection.execute("SELECT status FROM sessions")
        } == {"waiting", "active", "finished"}
        assert (
            connection.execute("SELECT count(*) AS n FROM final_scores").fetchone()["n"]
            == 4
        )
        assert (
            connection.execute("SELECT count(*) AS n FROM sabotage_actions").fetchone()[
                "n"
            ]
            == 0
        )
        assert (
            connection.execute(
                "SELECT count(*) AS n FROM challenge_completions"
            ).fetchone()["n"]
            == 0
        )
    assert MatchRepository(pg_database).read_result(finished[0]) is None
    assert MatchRepository(pg_database).read_result(finished[1]) is not None
    assert (
        pg_service.lobby(
            waiting.room_code, f"Bearer {waiting.player_token}"
        ).player_count
        == 1
    )
    with pytest.raises(ValueError, match="Retention"):
        cleanup_completed(pg_database, 0, apply=True)


@pytest.mark.parametrize("previous_version", [7, 8, 9, 10])
def test_communication_upgrade_preserves_legacy_chat_and_reports(
    pg_database, pg_full_room, tmp_path, previous_version
):
    puzzles, _ = synthetic_release_file(tmp_path)
    seed_challenges(pg_database, release_file=puzzles)
    host, (_, guest, _, _) = pg_full_room
    for version in range(12, previous_version, -1):
        assert migrate(pg_database, down=True) == [version]
    with pg_database.connect() as connection:
        database_name = connection.info.dbname
        connection.execute(
            """INSERT INTO voice_reports (session_id, reporter_id, reported_id, category)
               VALUES (%s, %s, %s, 'OTHER')""",
            (host.session_id, host.player_id, guest.player_id),
        )
        if previous_version >= 8:
            connection.execute(
                """INSERT INTO chat_messages (session_id, player_id, client_id, body)
                   VALUES (%s, %s, %s, 'Legacy lobby message')""",
                (host.session_id, guest.player_id, uuid4()),
            )

    report = upgrade_to_011(pg_database, puzzles, expected_database=database_name)
    assert report["schema_version"] == current_version(pg_database) == 11
    assert report["before"] == report["after"]
    assert report["after"]["voice_reports"] == 1
    with pg_database.connect() as connection:
        assert connection.execute(
            "SELECT channel, reporter_name, reported_name FROM voice_reports"
        ).fetchone() == {
            "channel": "VOICE",
            "reporter_name": "Host",
            "reported_name": "Guest 0",
        }
        if previous_version >= 8:
            assert report["after"]["chat_messages"] == 1
            assert connection.execute(
                "SELECT sender_name, sender_avatar, sender_is_bot, body FROM chat_messages"
            ).fetchone() == {
                "sender_name": "Guest 0",
                "sender_avatar": "orbit",
                "sender_is_bot": False,
                "body": "Legacy lobby message",
            }
    check_release_challenges(pg_database, puzzles)


def test_final_score_migration_backfills_legacy_results(
    pg_database, pg_service, pg_full_room
):
    host, _ = pg_full_room
    pg_service.start(host.room_code, f"Bearer {host.player_token}")
    MatchRepository(pg_database).record_result(
        MatchResult(host.session_id, Winner.MAFIA, WinReason.MAFIA_PARITY, 0, 1)
    )
    expected = MatchRepository(pg_database).read_result(host.session_id)
    assert expected is not None
    assert sorted(expected.scores.values()) == [0, 0, 0, 100]
    assert migrate(pg_database, down=True) == [12]
    assert migrate(pg_database, down=True) == [11]
    assert migrate(pg_database, down=True) == [10]
    assert migrate(pg_database, down=True) == [9]
    assert migrate(pg_database, down=True) == [8]
    assert migrate(pg_database, down=True) == [7]
    assert migrate(pg_database, down=True) == [6]
    assert migrate(pg_database, down=True) == [5]
    assert migrate(pg_database, down=True) == [4]
    assert migrate(pg_database) == [4, 5, 6, 7, 8, 9, 10, 11, 12]
    reopened = replace(pg_database)
    assert MatchRepository(reopened).read_result(host.session_id) == expected
