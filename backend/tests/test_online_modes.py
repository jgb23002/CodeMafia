import base64
import hashlib
import hmac
import time
from concurrent.futures import ThreadPoolExecutor
from secrets import token_urlsafe
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.app.config import Settings
from backend.app.db.migrations import migrate
from backend.app.db.seeds import seed_challenges
from backend.app.main import create_app
from backend.app.matches import MatchRepository, MatchResult, Winner, WinReason
from backend.app.matchmaking import Matchmaking
from backend.app.sessions.postgres import PostgresRepository
from backend.app.sessions.repository import Phase
from backend.app.sessions.service import SessionError

pytestmark = pytest.mark.postgres
ORIGIN = "http://localhost:5173"
SDP = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"


def bearer(token):
    return f"Bearer {token}"


def headers(token):
    return {"Authorization": bearer(token)}


def find(service, name="Guest"):
    return service.find(name, bearer(token_urlsafe(32)))


def start_discussion(database, service, host, *, seconds=60):
    service.start(host.room_code, bearer(host.player_token))
    with database.connect() as connection:
        connection.execute(
            """UPDATE sessions SET phase = 'DISCUSSION', phase_started_at = now(),
               phase_deadline = now() + make_interval(secs => %s) WHERE id = %s""",
            (seconds, host.session_id),
        )


def force_countdown(database, room_code):
    with database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET matchmaking_starts_at = now() - interval '1 second' WHERE room_code = %s",
            (room_code,),
        )


def test_matchmaking_concurrency_same_key_capacity_fifo_and_isolation(
    pg_database, pg_service
):
    private = pg_service.create("Private")
    service = Matchmaking(PostgresRepository(pg_database))
    key = bearer(token_urlsafe(32))
    with ThreadPoolExecutor(max_workers=8) as pool:
        retries = list(pool.map(lambda _: service.find("Repeated", key), range(8)))
        guests = list(pool.map(lambda i: find(service, f"Guest {i}"), range(7)))
    assert len({(seat.session_id, seat.player_id) for seat in retries}) == 1
    room = retries[0]
    rooms = {seat.room_code for seat in [room, *guests]}
    assert len(rooms) == 2 and private.room_code not in rooms
    assert sum(seat.room_code == room.room_code for seat in guests) == 3
    for seat in [room, *guests]:
        assert (
            len(service.status(seat.room_code, bearer(seat.player_token)).players) == 4
        )
    with pytest.raises(SessionError, match="Find a Match"):
        pg_service.join(room.room_code, "Code guess")
    with pytest.raises(SessionError, match="not belong"):
        service.status(room.room_code, bearer(private.player_token))
    with pytest.raises(SessionError, match="automatically"):
        pg_service.start(room.room_code, bearer(room.player_token))


def test_ready_countdown_cancellation_restart_and_start_exactly_once(
    pg_database, pg_service
):
    repository = PostgresRepository(pg_database)
    service = Matchmaking(repository)
    original = find(service, "Original")
    with pytest.raises(SessionError, match="all four seats"):
        service.status(original.room_code, bearer(original.player_token), True)
    seats = [original, *(find(service) for _ in range(3))]
    for seat in seats:
        before = service.status(seat.room_code, bearer(seat.player_token), True)
    assert before.countdown_ends_at is not None and before.phase == Phase.WAITING

    service.leave(original.room_code, bearer(original.player_token))
    with pytest.raises(SessionError, match="search has ended"):
        service.find("Repeated cancellation", bearer(original.player_token))
    restarted = Matchmaking(PostgresRepository(pg_database))
    retained = restarted.status(seats[1].room_code, bearer(seats[1].player_token))
    assert len(retained.players) == 3 and retained.countdown_ends_at is None
    assert not any(p.ready for p in retained.players)
    replacement = find(restarted)
    assert replacement.room_code == original.room_code
    current = [*seats[1:], replacement]
    for seat in current:
        restarted.status(seat.room_code, bearer(seat.player_token), True)
    force_countdown(pg_database, replacement.room_code)
    with ThreadPoolExecutor(max_workers=4) as pool:
        states = list(
            pool.map(
                lambda seat: restarted.status(
                    seat.room_code, bearer(seat.player_token)
                ),
                current,
            )
        )
    assert all(state.phase == Phase.SABOTAGE for state in states)
    roles = {
        pg_service.private_state(s.room_code, bearer(s.player_token)).my_role
        for s in current
    }
    assert len(roles) == 4
    assert find(restarted).room_code != replacement.room_code
    with pytest.raises(SessionError, match="no longer waiting"):
        restarted.leave(replacement.room_code, bearer(replacement.player_token))


def test_presence_expiry_and_waiting_leave(pg_database, pg_service):
    service = Matchmaking(PostgresRepository(pg_database))
    seats = [find(service) for _ in range(4)]
    host = seats[0]
    for seat in seats:
        service.status(seat.room_code, bearer(seat.player_token), True)
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE players SET waiting_seen_at = now() - interval '12 seconds' WHERE id = %s",
            (host.player_id,),
        )
    status = service.status(seats[1].room_code, bearer(seats[1].player_token))
    assert status.countdown_ends_at is None
    assert not status.players[0].connected and not status.players[0].ready
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE players SET waiting_seen_at = now() - interval '40 seconds' WHERE id = %s",
            (host.player_id,),
        )
    assert find(service).room_code == host.room_code
    with pytest.raises(SessionError, match="search has ended"):
        service.find("Expired", bearer(host.player_token))

    private = pg_service.create("Host")
    guest = pg_service.join(private.room_code, "Guest")
    service.leave(private.room_code, bearer(guest.player_token))
    assert (
        pg_service.lobby(private.room_code, bearer(private.player_token)).player_count
        == 1
    )
    service.leave(private.room_code, bearer(private.player_token))
    with pytest.raises(SessionError):
        pg_service.lobby(private.room_code, bearer(private.player_token))


def test_ready_start_racing_leave_has_one_serial_outcome(pg_database):
    service = Matchmaking(PostgresRepository(pg_database))
    seats = [find(service) for _ in range(4)]
    first, departing = seats[:2]
    for seat in seats:
        service.status(seat.room_code, bearer(seat.player_token), True)
    force_countdown(pg_database, first.room_code)

    def leave():
        try:
            service.leave(departing.room_code, bearer(departing.player_token))
            return True
        except SessionError as error:
            assert error.code == "GAME_ALREADY_STARTED"
            return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        leaving = pool.submit(leave)
        polling = pool.submit(
            service.status, first.room_code, bearer(first.player_token)
        )
        left, state = leaving.result(), polling.result()
    assert (state.phase, len(state.players)) == (
        (Phase.WAITING, 3) if left else (Phase.SABOTAGE, 4)
    )


def test_api_admission_and_authorization(pg_client):
    assert (
        pg_client.post(
            "/api/sessions/matchmaking", json={"display_name": "Guest"}
        ).status_code
        == 401
    )
    token = token_urlsafe(32)
    response = pg_client.post(
        "/api/sessions/matchmaking",
        json={"display_name": "Guest"},
        headers=headers(token),
    )
    assert response.status_code == 201
    code = response.json()["room_code"]
    assert pg_client.get(f"/api/sessions/{code}/matchmaking").status_code == 401
    assert (
        pg_client.get(
            f"/api/sessions/{code}/matchmaking", headers=headers(token)
        ).json()["capacity"]
        == 4
    )
    assert (
        pg_client.post(
            f"/api/sessions/{code}/leave", headers=headers(token)
        ).status_code
        == 204
    )
    assert (
        pg_client.post(
            "/api/sessions/matchmaking",
            json={"display_name": "Guest"},
            headers=headers(token),
        ).status_code
        == 410
    )
    for _ in range(27):
        assert (
            pg_client.post("/api/sessions", json={"display_name": "Host"}).status_code
            == 201
        )
    assert (
        pg_client.post("/api/sessions", json={"display_name": "Host"}).status_code
        == 429
    )


def test_upgrade_preserves_preexisting_match_and_scores(
    pg_database, pg_service, pg_full_room
):
    host, _ = pg_full_room
    pg_service.create("Waiting private host")
    pg_service.start(host.room_code, bearer(host.player_token))
    MatchRepository(pg_database).record_result(
        MatchResult(host.session_id, Winner.MAFIA, WinReason.ROUND_LIMIT, 0, 1)
    )
    seed_challenges(pg_database)
    original = MatchRepository(pg_database).read_result(host.session_id)

    def snapshot():
        with pg_database.connect() as connection:
            return [
                connection.execute(statement).fetchall()
                for statement in (
                    "SELECT to_jsonb(s) - 'challenge_deck' AS session FROM sessions s ORDER BY id",
                    "SELECT to_jsonb(p) - 'is_bot' - 'avatar_id' AS player FROM players p ORDER BY id",
                    "SELECT * FROM results ORDER BY session_id",
                    "SELECT * FROM final_scores ORDER BY session_id, player_id",
                    "SELECT to_jsonb(c) - 'deck' AS challenge FROM challenges c ORDER BY id",
                )
            ]

    assert migrate(pg_database, down=True) == [12]

    assert migrate(pg_database, down=True) == [11]
    assert migrate(pg_database, down=True) == [10]
    assert migrate(pg_database, down=True) == [9]
    assert migrate(pg_database, down=True) == [8]
    assert migrate(pg_database, down=True) == [7]
    previous_data = snapshot()
    assert all(previous_data)
    assert MatchRepository(pg_database).read_result(host.session_id) == original
    assert migrate(pg_database) == [7, 8, 9, 10, 11, 12]
    assert snapshot() == previous_data
    with pg_database.connect() as connection:
        # Migration 012: every existing room and challenge belongs to the STANDARD deck.
        assert (
            connection.execute(
                """SELECT (SELECT count(*) FROM sessions WHERE challenge_deck <> 'STANDARD')
                    + (SELECT count(*) FROM challenges WHERE deck <> 'STANDARD') AS other"""
            ).fetchone()["other"]
            == 0
        )
    assert MatchRepository(pg_database).read_result(host.session_id) == original
    with pg_database.connect() as connection:
        members = connection.execute(
            "SELECT is_bot FROM players WHERE session_id = %s", (host.session_id,)
        ).fetchall()
        assert members == [{"is_bot": False}] * 4
    assert migrate(pg_database, down=True) == [12]
    assert migrate(pg_database, down=True) == [11]
    assert migrate(pg_database, down=True) == [10]
    assert migrate(pg_database, down=True) == [9]
    assert migrate(pg_database, down=True) == [8]
    assert migrate(pg_database, down=True) == [7]
    assert migrate(pg_database, down=True) == [6]
    assert MatchRepository(pg_database).read_result(host.session_id) == original
    assert migrate(pg_database) == [6, 7, 8, 9, 10, 11, 12]
    assert MatchRepository(pg_database).read_result(host.session_id) == original
    with pg_database.connect() as connection:
        assert (
            connection.execute(
                "SELECT mode FROM sessions WHERE id = %s", (host.session_id,)
            ).fetchone()["mode"]
            == "PRIVATE"
        )


def test_voice_auth_phase_origin_elimination_and_room_isolation(
    pg_client, pg_database, pg_service, pg_full_room
):
    host, members = pg_full_room
    path = f"/api/sessions/{host.room_code}/voice"
    with pytest.raises(WebSocketDisconnect):
        with pg_client.websocket_connect(
            path, headers={"Origin": "https://elsewhere.example"}
        ):
            pass
    with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
        ws.send_json({"type": "auth", "token": host.player_token})
        assert ws.receive_json()["type"] == "welcome"
    start_discussion(pg_database, pg_service, host)
    outsider = pg_service.create("Outsider")
    for token in (outsider.player_token, token_urlsafe(32)):
        with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
            ws.send_json({"type": "auth", "token": token})
            assert ws.receive()["code"] == 1008
    target = members[-1]
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE players SET is_active = false, eliminated_round = 3 WHERE id = %s",
            (target.player_id,),
        )
    with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
        ws.send_json({"type": "auth", "token": target.player_token})
        assert ws.receive()["code"] == 1008


def test_relay_validation_disconnect_reconnect_and_expiry(
    pg_client, pg_database, pg_service, pg_full_room
):
    host, members = pg_full_room
    friend = members[-1]
    start_discussion(pg_database, pg_service, host)
    path = f"/api/sessions/{host.room_code}/voice"
    with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as first:
        first.send_json({"type": "auth", "token": host.player_token})
        welcome = first.receive_json()
        assert welcome["player_id"] == host.player_id and welcome["peers"] == []
        for _ in range(2):
            with pg_client.websocket_connect(
                path, headers={"Origin": ORIGIN}
            ) as second:
                second.send_json({"type": "auth", "token": friend.player_token})
                assert second.receive_json()["peers"] == [
                    {"player_id": host.player_id, "muted": True}
                ]
                assert first.receive_json() == {
                    "type": "joined",
                    "player_id": friend.player_id,
                    "muted": True,
                }
                first.send_json({"type": "offer", "to": friend.player_id, "sdp": SDP})
                assert second.receive_json() == {
                    "type": "offer",
                    "from": host.player_id,
                    "sdp": SDP,
                }
                second.send_json({"type": "answer", "to": host.player_id, "sdp": SDP})
                assert first.receive_json() == {
                    "type": "answer",
                    "from": friend.player_id,
                    "sdp": SDP,
                }
                candidate = {
                    "candidate": "candidate:1 1 UDP 1 127.0.0.1 9999 typ host",
                    "sdpMLineIndex": 0,
                }
                first.send_json(
                    {"type": "ice", "to": friend.player_id, "candidate": candidate}
                )
                assert second.receive_json() == {
                    "type": "ice",
                    "from": host.player_id,
                    "candidate": candidate,
                }
                first.send_json({"type": "mute", "muted": False})
                assert second.receive_json()["muted"] is False
                first.send_json({"type": "mute", "muted": True})
                assert second.receive_json()["muted"] is True
                first.send_json({"type": "offer", "to": str(uuid4()), "sdp": SDP})
                assert first.receive_json()["type"] == "unavailable"
                second.send_json(
                    {
                        "type": "ice",
                        "to": host.player_id,
                        "from": host.player_id,
                        "candidate": candidate,
                    }
                )
                assert second.receive()["code"] == 1008
            assert first.receive_json() == {
                "type": "left",
                "player_id": friend.player_id,
            }
        # Voice follows the seat through phases, including the final results.
        for phase, round_number in (
            ("VOTING", 1),
            ("ROUND_RESULTS", 1),
            ("SABOTAGE", 2),
            ("CHALLENGE", 2),
        ):
            with pg_database.connect() as connection:
                connection.execute(
                    """UPDATE sessions SET phase = %s, round = %s, phase_deadline = now()
                       WHERE id = %s""",
                    (phase, round_number, host.session_id),
                )
            first.send_json({"type": "ping"})
            assert first.receive_json() == {"type": "pong"}
        MatchRepository(pg_database).record_result(
            MatchResult(host.session_id, Winner.MAFIA, WinReason.ROUND_LIMIT, 0, 2)
        )
        first.send_json({"type": "ping"})
        assert first.receive_json() == {"type": "pong"}
        with pg_database.connect() as connection:
            connection.execute(
                "UPDATE players SET is_active = false, eliminated_round = 3 WHERE id = %s",
                (host.player_id,),
            )
        first.send_json({"type": "ping"})
        assert first.receive_json() == {"type": "ended"}
        assert first.receive()["code"] == 1008


def test_voice_rejects_invalid_audio_and_rate_flood(
    pg_client, pg_database, pg_service, pg_full_room
):
    host, members = pg_full_room
    start_discussion(pg_database, pg_service, host)
    path = f"/api/sessions/{host.room_code}/voice"
    friend = members[-1]
    with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as other:
        other.send_json({"type": "auth", "token": friend.player_token})
        assert other.receive_json()["type"] == "welcome"
        with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
            ws.send_json({"type": "auth", "token": host.player_token})
            assert ws.receive_json()["type"] == "welcome"
            ws.send_json(
                {
                    "type": "offer",
                    "to": friend.player_id,
                    "sdp": SDP.replace("m=audio", "m=video"),
                }
            )
            assert ws.receive()["code"] == 1008
    with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
        ws.send_json({"type": "auth", "token": host.player_token})
        assert ws.receive_json()["type"] == "welcome"
        for _ in range(80):
            ws.send_json({"type": "ping"})
            assert ws.receive_json()["type"] == "pong"
        ws.send_json({"type": "ping"})
        assert ws.receive()["code"] == 1008


def test_private_stun_stays_available_when_public_relay_exhausts_quota(
    pg_database, pg_service, pg_full_room, monkeypatch
):
    host, _ = pg_full_room
    start_discussion(pg_database, pg_service, host)
    path = f"/api/sessions/{host.room_code}/voice"
    urls = tuple(f"stun:stun{suffix}.l.google.com:19302" for suffix in ("", 1, 2))
    settings = Settings(
        pg_database.url,
        voice_stun_urls=urls,
        voice_public_enabled=True,
        voice_turnix_token="test-only-token",
    )
    requests = []

    def exhausted(request, timeout):
        requests.append(request.full_url)
        raise OSError("relay quota reached")

    monkeypatch.setattr("backend.app.voice.urlopen", exhausted)
    with TestClient(create_app(settings, database=pg_database)) as client:
        with client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
            ws.send_json({"type": "auth", "token": host.player_token})
            config = ws.receive_json()
            assert config["type"] == "welcome"
            assert config["ice_servers"] == [{"urls": list(urls)}]
            assert not config["relay_only"]
            assert not requests

        with pg_database.connect() as connection:
            connection.execute(
                "UPDATE sessions SET mode = 'PUBLIC' WHERE id = %s", (host.session_id,)
            )
        with client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
            ws.send_json({"type": "auth", "token": host.player_token})
            assert ws.receive_json() == {"type": "relay_unavailable"}
            assert ws.receive()["code"] == 1008
        assert requests == ["https://turnix.io/api/v1/credentials/ice"]
        assert (
            client.get(
                f"/api/sessions/{host.room_code}/game",
                headers=headers(host.player_token),
            ).status_code
            == 200
        )


def test_voice_relay_only_issues_temporary_credentials_and_filters_host_candidates(
    pg_database, pg_service, pg_full_room
):
    host, members = pg_full_room
    friend = members[-1]
    start_discussion(pg_database, pg_service, host)
    path = f"/api/sessions/{host.room_code}/voice"
    settings = Settings(
        database_url=pg_database.url,
        voice_turn_urls=("turn:relay.example.org:3478",),
        voice_turn_secret="test-only-coturn-shared-secret",
        voice_relay_only=True,
    )
    with TestClient(create_app(settings, database=pg_database)) as client:
        with client.websocket_connect(path, headers={"Origin": ORIGIN}) as listener:
            listener.send_json({"type": "auth", "token": friend.player_token})
            config = listener.receive_json()
            server = config["ice_servers"][0]
            expiry, identity = server["username"].split(":", maxsplit=1)
            assert config["relay_only"] and identity == f"codemafia-{friend.player_id}"
            assert 0 < int(expiry) - int(time.time()) <= 1800
            assert base64.b64decode(server["credential"]) == hmac.digest(
                settings.voice_turn_secret.encode(),
                server["username"].encode(),
                hashlib.sha1,
            )
            with client.websocket_connect(path, headers={"Origin": ORIGIN}) as sender:
                sender.send_json({"type": "auth", "token": host.player_token})
                assert sender.receive_json()["type"] == "welcome"
                assert listener.receive_json()["type"] == "joined"
                for kind in ("host", "relay"):
                    sender.send_json(
                        {
                            "type": "ice",
                            "to": friend.player_id,
                            "candidate": {
                                "candidate": f"candidate:1 1 UDP 1 127.0.0.1 9999 typ {kind}"
                            },
                        }
                    )
                assert listener.receive_json()["candidate"]["candidate"].endswith(
                    "typ relay"
                )


def test_report_is_stored_once_with_session_membership(
    pg_client, pg_database, pg_service, pg_full_room
):
    host, members = pg_full_room
    start_discussion(pg_database, pg_service, host)
    target = members[-1]
    path = f"/api/sessions/{host.room_code}/voice/reports"
    for _ in range(2):
        assert pg_client.post(
            path,
            json={"player_id": target.player_id, "category": "HARASSMENT"},
            headers=headers(host.player_token),
        ).json() == {"received": True}
    assert (
        pg_client.post(
            path,
            json={"player_id": host.player_id, "category": "OTHER"},
            headers=headers(host.player_token),
        ).status_code
        == 422
    )
    with pg_database.connect() as connection:
        assert (
            connection.execute(
                "SELECT count(*) AS total FROM voice_reports"
            ).fetchone()["total"]
            == 1
        )


def test_voice_reports_a_database_outage_as_temporary(
    pg_client, pg_database, pg_service, pg_full_room, monkeypatch
):
    host, _ = pg_full_room
    start_discussion(pg_database, pg_service, host)

    def unavailable(*_args):
        raise psycopg.OperationalError("private connection detail")

    monkeypatch.setattr("backend.app.voice.eligible", unavailable)
    path = f"/api/sessions/{host.room_code}/voice"
    with pg_client.websocket_connect(path, headers={"Origin": ORIGIN}) as ws:
        ws.send_json({"type": "auth", "token": host.player_token})
        closed = ws.receive()
        assert closed["code"] == 1011 and "private" not in str(closed)
