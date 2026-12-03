import json
from dataclasses import replace
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.db.cleanup import cleanup_completed
from backend.app.db.migrations import migrate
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

    rows = load_challenges()
    for row in rows:
        row["prompt"] = f"Synthetic verification prompt for {row['id']}"
        row["answer_key"] = {"accepted": [uuid4().hex]}
    seed = tmp_path / "isolated-test-content.json"
    seed.write_text(json.dumps({"schema_version": 1, "challenges": rows}))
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
    assert migrate(pg_database, down=True) == [6]
    assert migrate(pg_database, down=True) == [5]
    assert migrate(pg_database, down=True) == [4]
    assert migrate(pg_database) == [4, 5, 6]
    reopened = replace(pg_database)
    assert MatchRepository(reopened).read_result(host.session_id) == expected
