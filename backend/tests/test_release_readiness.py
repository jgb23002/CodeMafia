from dataclasses import replace
from datetime import datetime, timezone

import pytest

from backend.app.db.cleanup import cleanup_completed
from backend.app.db.migrations import migrate
from backend.app.db.seeds import seed_challenges
from backend.app.matches import MatchRepository, MatchResult, Winner, WinReason
from backend.app.sessions.service import SessionService

pytestmark = pytest.mark.postgres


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
    assert migrate(pg_database, down=True) == [4]
    assert migrate(pg_database) == [4]
    reopened = replace(pg_database)
    assert MatchRepository(reopened).read_result(host.session_id) == expected
