"""Shared communication from matchmaking and waiting rooms through final results."""

from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.db.migrations import current_version, migrate
from backend.app.main import create_app
from backend.app.matches import MatchRepository, MatchResult, Winner, WinReason
from backend.app.matchmaking import Matchmaking
from backend.app.sessions.postgres import PostgresRepository
from backend.tests.test_online_modes import ORIGIN, SDP
from backend.tests.test_public_bots import age_room, find, public_service, token

pytestmark = pytest.mark.postgres


@pytest.mark.parametrize("human_count", [1, 2, 3, 4])
def test_public_lobby_communication_admits_humans_and_excludes_bots(
    pg_database, human_count
):
    service = public_service(pg_database)
    humans = [find(service, f"Human {i}") for i in range(human_count)]
    host = humans[0]
    age_room(pg_database, host, 8)
    seats = service.status(host.room_code, token(host)).players
    assert sum(p.is_bot for p in seats) == 4 - human_count
    path = f"/api/sessions/{host.room_code}"
    app = create_app(
        Settings(
            database_url=pg_database.url,
            voice_public_enabled=True,
            voice_public_relay_only=False,
        ),
        database=pg_database,
    )
    with TestClient(app) as client:
        posted = client.post(
            path + "/chat",
            headers={"Authorization": token(host)},
            json={"client_id": str(uuid4()), "text": "Ready in the lobby"},
        )
        assert posted.status_code == 201
        for player in humans:
            response = client.get(
                path + "/chat", headers={"Authorization": token(player)}
            )
            data = response.json()
            assert data["messages"] == [posted.json()]
            assert data["can_send"]
            assert {p["player_id"] for p in data["players"] if not p["is_bot"]} == {
                human.player_id for human in humans
            }
            assert all("role" not in p for p in data["players"])
        with client.websocket_connect(
            path + "/voice", headers={"Origin": ORIGIN}
        ) as first:
            first.send_json({"type": "auth", "token": host.player_token})
            if human_count == 1:
                assert first.receive()["code"] == 1008
            else:
                assert first.receive_json()["peers"] == []
                friend = humans[1]
                with client.websocket_connect(
                    path + "/voice", headers={"Origin": ORIGIN}
                ) as second:
                    second.send_json({"type": "auth", "token": friend.player_token})
                    assert second.receive_json()["peers"] == [
                        {"player_id": host.player_id, "muted": True}
                    ]
                    assert first.receive_json()["player_id"] == friend.player_id
                    second.send_json(
                        {"type": "offer", "to": host.player_id, "sdp": SDP}
                    )
                    assert first.receive_json()["from"] == friend.player_id
                    if human_count < 4:
                        bot = next(p for p in seats if p.is_bot)
                        second.send_json(
                            {"type": "offer", "to": bot.player_id, "sdp": SDP}
                        )
                        assert second.receive_json() == {
                            "type": "unavailable",
                            "player_id": bot.player_id,
                        }


def test_waiting_messages_and_reports_survive_a_seat_leaving(
    pg_client, pg_database, pg_full_room
):
    host, (_, guest, reporter, _) = pg_full_room
    path = f"/api/sessions/{host.room_code}"

    def auth(player):
        return {"Authorization": token(player)}

    sent = pg_client.post(
        path + "/chat",
        headers=auth(guest),
        json={"client_id": str(uuid4()), "text": "<b>Lobby message</b>"},
    )
    assert sent.status_code == 201 and sent.json()["text"] == "<b>Lobby message</b>"
    report = {"category": "HARASSMENT", "player_id": guest.player_id, "channel": "TEXT"}
    assert (
        pg_client.post(
            path + "/voice/reports", headers=auth(host), json=report
        ).status_code
        == 201
    )

    Matchmaking(PostgresRepository(pg_database)).leave(host.room_code, token(guest))
    assert pg_client.get(path + "/chat", headers=auth(guest)).status_code == 401
    history = pg_client.get(path + "/chat", headers=auth(host)).json()
    assert history["messages"] == [sent.json()]
    assert guest.player_id not in {p["player_id"] for p in history["players"]}
    assert (
        pg_client.post(
            path + "/voice/reports", headers=auth(reporter), json=report
        ).status_code
        == 201
    )
    assert (
        pg_client.post(
            path + "/voice/reports", headers=auth(reporter), json=report
        ).status_code
        == 201
    )
    with pg_database.connect() as connection:
        rows = connection.execute(
            "SELECT channel, reported_id::text, reported_name FROM voice_reports ORDER BY created_at"
        ).fetchall()
        assert (
            rows
            == [
                dict(
                    channel="TEXT", reported_id=guest.player_id, reported_name="Guest 0"
                )
            ]
            * 2
        )
    assert migrate(pg_database, down=True) == [12]
    # The old schema cannot represent messages or reports about a departed seat.
    with pytest.raises(psycopg.errors.RaiseException, match="cannot retain"):
        migrate(pg_database, down=True)
    assert current_version(pg_database) == 11


def test_final_results_keep_chat_open_for_active_players_only(
    pg_client, pg_database, pg_service, pg_full_room
):
    host, (_, eliminated, _, _) = pg_full_room
    pg_service.start(host.room_code, token(host))
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET phase = 'VOTING', round = 5 WHERE id = %s",
            (host.session_id,),
        )
        connection.execute(
            "UPDATE players SET is_active = false, eliminated_round = 3 WHERE id = %s",
            (eliminated.player_id,),
        )
    MatchRepository(pg_database).record_result(
        MatchResult(host.session_id, Winner.MAFIA, WinReason.ROUND_LIMIT, 0, 5)
    )
    path = f"/api/sessions/{host.room_code}/chat"
    body = {"client_id": str(uuid4()), "text": "Good game"}
    sent = pg_client.post(path, headers={"Authorization": token(host)}, json=body)
    assert sent.status_code == 201
    headers = {"Authorization": token(eliminated)}
    chat = pg_client.get(path, headers=headers).json()
    assert not chat["can_send"] and chat["messages"] == [sent.json()]
    denied = pg_client.post(path, headers=headers, json=body)
    assert (
        denied.status_code == 403
        and denied.json()["error"]["code"] == "PLAYER_ELIMINATED"
    )
