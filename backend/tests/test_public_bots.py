from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe

import pytest
from fastapi.testclient import TestClient

from backend.app.challenges.postgres import PostgresChallengeRepository
from backend.app.challenges.service import ChallengeService
from backend.app.config import Settings
from backend.app.db.seeds import seed_challenges
from backend.app.game.postgres import PostgresGameRepository
from backend.app.game.rules import PhaseTimings
from backend.app.game.service import GameService
from backend.app.main import create_app
from backend.app.matches import MatchRepository, WinReason
from backend.app.matchmaking import Matchmaking
from backend.app.results import ResultsService
from backend.app.sabotage import SabotageAction
from backend.app.sessions.postgres import PostgresRepository
from backend.app.sessions.repository import Phase, Role
from backend.app.voice import eligible

pytestmark = pytest.mark.postgres


def token(seat):
    return f"Bearer {seat.player_token}"


def find(service, name="Human"):
    return service.find(name, f"Bearer {token_urlsafe(32)}")


def age_room(database, seat, seconds):
    with database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET created_at = now() - make_interval(secs => %s) WHERE id = %s",
            (seconds, seat.session_id),
        )


def public_service(database):
    return Matchmaking(PostgresRepository(database), bot_delays=(3, 5, 7))


@pytest.mark.parametrize("human_count", [1, 2, 3, 4])
def test_gradual_fill_keeps_human_control_of_readiness(pg_database, human_count):
    service = public_service(pg_database)
    humans = [find(service, f"Human {index}") for index in range(human_count)]
    host = humans[0]
    assert {seat.session_id for seat in humans} == {host.session_id}
    for age, max_bots in [(1, 0), (4, 1), (6, 2), (8, 3)]:
        age_room(pg_database, host, age)
        state = service.status(host.room_code, token(host))
        bots = [player for player in state.players if player.is_bot]
        assert len(bots) == min(max_bots, 4 - human_count)
        assert all(bot.ready and bot.connected for bot in bots)
        assert len({player.display_name for player in state.players}) == len(
            state.players
        )
        assert state.countdown_ends_at is None

    for human in humans:
        state = service.status(host.room_code, token(human), True)
    assert state.phase == Phase.WAITING and state.countdown_ends_at is not None


def started_with_bots(database):
    service = public_service(database)
    host = find(service)
    age_room(database, host, 8)
    waiting = service.status(host.room_code, token(host), True)
    assert waiting.countdown_ends_at is not None
    with database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET matchmaking_starts_at = now() - interval '1 second' WHERE id = %s",
            (host.session_id,),
        )
    assert service.status(host.room_code, token(host)).phase == Phase.SABOTAGE
    return service, host


def test_concurrent_search_replaces_bots_and_preserves_private_rooms(
    pg_database, pg_service
):
    service = public_service(pg_database)
    private = pg_service.create("Private")
    host = find(service, "ShadowByte")
    age_room(pg_database, host, 8)

    with ThreadPoolExecutor(max_workers=6) as workers:
        states = list(
            workers.map(
                lambda _: service.status(host.room_code, token(host), True), range(6)
            )
        )
    assert len({state.countdown_ends_at for state in states}) == 1
    assert all(len(state.players) == 4 for state in states)

    # Reconstruct the service to simulate a restart during countdown.
    service = public_service(pg_database)
    with ThreadPoolExecutor(max_workers=5) as workers:
        newcomers = list(workers.map(lambda n: find(service, f"Arrival {n}"), range(5)))
    assert Counter(seat.room_code for seat in [host, *newcomers])[host.room_code] == 4
    assert all(seat.room_code != private.room_code for seat in newcomers)
    resumed = service.status(host.room_code, token(host))
    assert len(resumed.players) == 4 and not any(p.is_bot for p in resumed.players)
    assert not any(p.ready for p in resumed.players)
    assert len(pg_service.lobby(private.room_code, token(private)).players) == 1


def test_last_human_cancellation_removes_only_the_waiting_bot_room(pg_database):
    service = public_service(pg_database)
    host = find(service)
    age_room(pg_database, host, 8)
    assert len(service.status(host.room_code, token(host)).players) == 4
    service.leave(host.room_code, token(host))
    with pg_database.connect() as connection:
        assert (
            connection.execute(
                "SELECT count(*) AS count FROM sessions WHERE id = %s",
                (host.session_id,),
            ).fetchone()["count"]
            == 0
        )


@pytest.mark.parametrize("human_count", [2, 3, 4])
def test_mixed_and_all_human_public_rooms_complete_and_store_results(
    pg_database, human_count
):
    seed_challenges(pg_database)
    waiting = public_service(pg_database)
    humans = [find(waiting, f"Player {index}") for index in range(human_count)]
    first = humans[0]
    age_room(pg_database, first, 8)
    for human in humans:
        lobby = waiting.status(first.room_code, token(human), True)
    assert lobby.countdown_ends_at is not None
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET matchmaking_starts_at = now() - interval '1 second' WHERE id = %s",
            (first.session_id,),
        )
    assert waiting.status(first.room_code, token(first)).phase == Phase.SABOTAGE
    now = datetime.now(UTC)

    def clock():
        return now

    game = GameService(
        PostgresGameRepository(pg_database),
        timings=PhaseTimings(6, 20, 6, 8, 4),
        bot_challenges=ChallengeService(
            PostgresChallengeRepository(pg_database), clock=clock
        ),
        clock=clock,
        bot_solve_probability=0.2,
    )
    for _ in range(150):
        snapshot = game.snapshot(first.room_code, token(first))
        if snapshot.phase == Phase.GAME_OVER:
            break
        if snapshot.phase == Phase.DISCUSSION:
            assert snapshot.discussion.eligible_players == human_count
            for human in humans:
                game.discussion_ready(
                    first.room_code, token(human), snapshot.round, True
                )
        if snapshot.phase == Phase.VOTING:
            for human in humans:
                current = game.snapshot(first.room_code, token(human))
                if current.phase == Phase.VOTING and not current.voting.has_voted:
                    game.vote(first.room_code, token(human), snapshot.round, None)
        now += timedelta(seconds=2)

    assert snapshot.phase == Phase.GAME_OVER
    results = ResultsService(
        PostgresRepository(pg_database), MatchRepository(pg_database)
    ).results(first.room_code, token(first))
    assert len(results.players) == 4
    assert sum(p.is_bot for p in results.players) == 4 - human_count
    assert results.reason in {WinReason.ROUND_LIMIT, WinReason.ESCAPED}


def test_humans_cannot_replace_bots_after_countdown(pg_database):
    service, host = started_with_bots(pg_database)
    newcomer = find(service, "Late human")
    assert newcomer.room_code != host.room_code
    state = service.status(host.room_code, token(host))
    assert state.phase == Phase.SABOTAGE
    assert sum(seat.is_bot for seat in state.players) == 3


@pytest.mark.parametrize("expected", list(WinReason))
def test_entire_one_human_game_through_every_win_condition(
    pg_database, monkeypatch, expected
):
    seed_challenges(pg_database)
    monkeypatch.setattr(
        "backend.app.sessions.service.secrets.SystemRandom.shuffle",
        lambda _, roles: roles.__setitem__(
            slice(None), [Role.CIVILIAN, Role.MAFIA, Role.DETECTIVE, Role.HACKER]
        ),
    )
    matchmaking, host = started_with_bots(pg_database)
    repository = PostgresRepository(pg_database)
    with repository.transaction() as tx:
        players = tx.list_players(host.session_id)
        roles = tx.get_roles(host.session_id)
    mafia = next(pid for pid, role in roles.items() if role == Role.MAFIA)
    parity_targets = [p.player_id for p in players if p.is_bot and p.player_id != mafia]

    def ballot(caller, candidates, round_number):
        if (
            round_number >= 3
            and expected == WinReason.MAFIA_ELIMINATED
            and mafia in candidates
        ):
            return mafia
        if round_number >= 3 and expected == WinReason.MAFIA_PARITY:
            target = parity_targets[min(round_number - 3, len(parity_targets) - 1)]
            if target in candidates:
                return target
        order = sorted([caller, *candidates])
        return order[(order.index(caller) + 1) % len(order)]

    class DeterministicTurns:
        def __init__(self, seed):
            _, self.round, self.phase, self.player_id = seed.split(":")

        def uniform(self, _lower, _upper):
            return 0.4

        def random(self):
            return 0.1

        def getrandbits(self, _bits):
            return 1000

        def choice(self, options):
            if self.phase == "VOTING":
                return ballot(self.player_id, options, int(self.round))
            if self.phase == "SABOTAGE":
                return SabotageAction.HIDE_CLUE
            return options[0]

    monkeypatch.setattr("backend.app.game.bots.Random", DeterministicTurns)
    clock = datetime.now(UTC)

    def now():
        return clock

    def make_engine():
        return GameService(
            PostgresGameRepository(pg_database),
            timings=PhaseTimings(10, 100, 5, 15, 5),
            bot_challenges=ChallengeService(
                PostgresChallengeRepository(pg_database), clock=now
            ),
            bot_solve_probability=1 if expected == WinReason.ESCAPED else 0,
            clock=now,
        )

    game = make_engine()
    seen = set()
    for _ in range(260):
        snapshot = game.snapshot(host.room_code, token(host))
        seen.add(snapshot.phase)
        if snapshot.phase == Phase.DISCUSSION:
            # Browserless participants never become a signaling peer.
            voice = eligible(pg_database, host.room_code, players[0].token_hash)
            if voice is not None:
                assert voice[2] == {host.player_id}
        if snapshot.phase == Phase.GAME_OVER:
            break
        if (
            snapshot.phase == Phase.VOTING
            and snapshot.me.is_active
            and not snapshot.voting.has_voted
        ):
            candidates = [
                p.player_id
                for p in snapshot.players
                if p.is_active and p.player_id != host.player_id
            ]
            game.vote(
                host.room_code,
                token(host),
                snapshot.round,
                ballot(host.player_id, candidates, snapshot.round),
            )
        clock += timedelta(seconds=3)
        # A restarted process must continue the same room and never duplicate turns.
        game = make_engine()

    assert snapshot.phase == Phase.GAME_OVER
    assert snapshot.result.reason == expected
    assert {Phase.CHALLENGE, Phase.DISCUSSION, Phase.VOTING} <= seen
    results = ResultsService(repository, MatchRepository(pg_database)).results(
        host.room_code, token(host)
    )
    assert sum(player.is_bot for player in results.players) == 3
    winner_points = 100 if results.winner.value == "MAFIA" else 300
    assert (
        sum(player.score for player in results.players)
        == winner_points + 10 * results.solved_count
    )
    assert matchmaking.status(host.room_code, token(host)).phase == Phase.GAME_OVER

    with pg_database.connect() as connection:
        attempts = connection.execute(
            """SELECT a.submitted_answer, a.is_correct, c.kind
               FROM attempts a JOIN challenges c ON a.challenge_id = c.id
               WHERE a.session_id = %s""",
            (host.session_id,),
        ).fetchall()
        assert attempts and all(
            a["submitted_answer"] == "Computer-controlled attempt" for a in attempts
        )
        assert not connection.execute(
            """SELECT 1 FROM attempts a JOIN challenges c ON a.challenge_id = c.id
               WHERE a.session_id = %s GROUP BY a.player_id, c.round HAVING count(*) > 1""",
            (host.session_id,),
        ).fetchone()
        assert any(a["is_correct"] for a in attempts) == (expected == WinReason.ESCAPED)
        if expected == WinReason.ESCAPED:
            assert {a["kind"] for a in attempts} == {"CODING", "ESCAPE"}
        assert (
            connection.execute(
                "SELECT count(*) AS count FROM sabotage_actions WHERE session_id = %s AND actor_id = %s",
                (host.session_id, mafia),
            ).fetchone()["count"]
            > 0
        )
        assert not connection.execute(
            """SELECT 1 FROM votes JOIN players ON players.id = votes.voter_id
               WHERE votes.session_id = %s AND votes.round > players.eliminated_round""",
            (host.session_id,),
        ).fetchone()


def test_public_voice_flag_and_bots_are_excluded_from_signaling(pg_database):
    service = public_service(pg_database)
    host, guest = find(service), find(service, "Second human")
    age_room(pg_database, host, 8)
    service.status(host.room_code, token(host), True)
    ready = service.status(host.room_code, token(guest), True)
    bot_id = next(p.player_id for p in ready.players if p.is_bot)
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET matchmaking_starts_at = now() - interval '1 second' WHERE id = %s",
            (host.session_id,),
        )
    service.status(host.room_code, token(host))
    with pg_database.connect() as connection:
        connection.execute(
            "UPDATE sessions SET phase = 'DISCUSSION', phase_started_at = now(), phase_deadline = now() + interval '60 seconds' WHERE id = %s",
            (host.session_id,),
        )

    origin = {"origin": "http://localhost:5173"}
    path = f"/api/sessions/{host.room_code}/voice"
    preset = Settings(database_url=pg_database.url)
    assert preset.voice_available("PRIVATE") and not preset.voice_available("PUBLIC")
    with TestClient(create_app(preset, database=pg_database)) as client:
        with client.websocket_connect(path, headers=origin) as socket:
            socket.send_json({"type": "auth", "token": host.player_token})
            assert socket.receive()["code"] == 1008

    settings = Settings(
        database_url=pg_database.url,
        voice_public_enabled=True,
        voice_public_relay_only=False,
    )
    with TestClient(create_app(settings, database=pg_database)) as client:
        with client.websocket_connect(path, headers=origin) as first:
            first.send_json({"type": "auth", "token": host.player_token})
            assert first.receive_json()["peers"] == []
            with client.websocket_connect(path, headers=origin) as second:
                second.send_json({"type": "auth", "token": guest.player_token})
                assert [p["player_id"] for p in second.receive_json()["peers"]] == [
                    host.player_id
                ]
                assert first.receive_json()["player_id"] == guest.player_id
                first.send_json(
                    {
                        "type": "offer",
                        "to": bot_id,
                        "sdp": "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n",
                    }
                )
                assert first.receive_json() == {
                    "type": "unavailable",
                    "player_id": bot_id,
                }
