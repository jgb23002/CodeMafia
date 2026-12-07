"""Public allocation and waiting-room operations on the existing session tables."""

from collections import OrderedDict, deque
from dataclasses import replace
from datetime import datetime, timedelta
from threading import Lock
from time import monotonic
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel, ConfigDict

from backend.app.sessions.postgres import PostgresRepository, PostgresTransaction
from backend.app.sessions.repository import (
    DEFAULT_AVATAR,
    AvatarId,
    IdentityCollision,
    Phase,
    Player,
    Room,
    RoomCodeCollision,
)
from backend.app.sessions.router import SessionRoute
from backend.app.sessions.schemas import PlayerInput, Registration
from backend.app.sessions.service import (
    CAPACITY,
    MAX_REGISTRATION_ATTEMPTS,
    SessionError,
    SessionService,
    bearer_hash,
    new_player,
    new_room_code,
    validate_code,
)

CONNECTED = timedelta(seconds=8)
EXPIRES = timedelta(seconds=35)
COUNTDOWN = timedelta(seconds=5)
Authorization = Annotated[str | None, Header()]
BOT_NAMES = (
    "ShadowByte",
    "CipherGhost",
    "ZeroTrace",
    "NullHunter",
    "PixelPhantom",
    "DebugKnight",
    "GhostProtocol",
    "BinaryRogue",
)


class AdmissionLimit:
    """Bounded, per-instance sliding window for the two anonymous entry points."""

    def __init__(self, limit: int = 30, seconds: int = 60):
        self.limit = limit
        self.seconds = seconds
        self.requests: OrderedDict[str, deque[float]] = OrderedDict()
        self.lock = Lock()

    def __call__(self, request: Request) -> None:
        key = request.client.host if request.client else "unknown"
        with self.lock:
            now = monotonic()
            while (
                self.requests
                and next(iter(self.requests.values()))[-1] <= now - self.seconds
            ):
                self.requests.popitem(last=False)
            if key not in self.requests:
                if len(self.requests) >= 4096:
                    raise SessionError(
                        429, "RATE_LIMITED", "Too many requests. Try again shortly."
                    )
                self.requests[key] = deque()
            entries = self.requests[key]
            while entries and entries[0] <= now - self.seconds:
                entries.popleft()
            if len(entries) >= self.limit:
                raise SessionError(
                    429, "RATE_LIMITED", "Too many requests. Try again shortly."
                )
            entries.append(now)
            self.requests.move_to_end(key)


class ReadyInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    ready: bool


class WaitingPlayer(BaseModel):
    player_id: str
    display_name: str
    connected: bool
    ready: bool
    is_bot: bool = False
    avatar_id: AvatarId = DEFAULT_AVATAR


class MatchStatus(BaseModel):
    room_code: str
    phase: Phase
    players: list[WaitingPlayer]
    capacity: Literal[4] = 4
    countdown_ends_at: datetime | None
    server_time: datetime


class Matchmaking(SessionService):
    def __init__(
        self,
        repository: PostgresRepository,
        *,
        enabled: bool = True,
        bot_delays: tuple[int, ...] = (),
    ):
        super().__init__(repository)
        self.enabled = enabled
        self.bot_delays = bot_delays

    @staticmethod
    def _lock(tx: PostgresTransaction) -> datetime:
        # All public writers take this lock before any room lock. It also
        # serializes creation when no eligible waiting row exists.
        tx.connection.execute(
            "SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':public-matchmaking'))"
        )
        return tx.connection.execute("SELECT clock_timestamp() AS now").fetchone()[
            "now"
        ]

    @staticmethod
    def _reset(tx: PostgresTransaction, session_id: str) -> None:
        tx.connection.execute(
            "UPDATE sessions SET matchmaking_starts_at = NULL WHERE id = %s",
            (session_id,),
        )
        tx.connection.execute(
            "UPDATE players SET ready = false WHERE session_id = %s AND ready AND NOT is_bot",
            (session_id,),
        )

    @classmethod
    def _remove(cls, tx: PostgresTransaction, room: Room, ids: list[str]) -> None:
        survivors = [
            player
            for player in tx.list_players(room.session_id)
            if not player.is_bot and player.player_id not in ids
        ]
        if not survivors or (room.mode == "PRIVATE" and room.host_player_id in ids):
            tx.connection.execute(
                "DELETE FROM sessions WHERE id = %s AND phase = 'WAITING'",
                (room.session_id,),
            )
            return
        if room.host_player_id in ids:
            tx.connection.execute(
                "UPDATE sessions SET host_player_id = %s WHERE id = %s",
                (survivors[0].player_id, room.session_id),
            )
        tx.connection.execute(
            "DELETE FROM players WHERE session_id = %s AND id = ANY(%s::uuid[])",
            (room.session_id, ids),
        )
        cls._reset(tx, room.session_id)

    @classmethod
    def _expire(cls, tx: PostgresTransaction, room: Room, now: datetime) -> list[str]:
        expired = [
            str(row["id"])
            for row in tx.connection.execute(
                "SELECT id FROM players WHERE session_id = %s AND NOT is_bot AND waiting_seen_at <= %s",
                (room.session_id, now - EXPIRES),
            )
        ]
        if expired:
            cls._remove(tx, room, expired)
        return expired

    def find(
        self,
        display_name: str,
        authorization: str | None,
        *,
        avatar_id: AvatarId = DEFAULT_AVATAR,
    ) -> Registration:
        if not self.enabled:
            raise SessionError(
                503, "MATCHMAKING_DISABLED", "Public matchmaking is unavailable."
            )
        digest = bearer_hash(authorization)
        token = authorization.split()[1]
        profile = PlayerInput(display_name=display_name, avatar_id=avatar_id)
        for _ in range(MAX_REGISTRATION_ATTEMPTS):
            try:
                with self._transaction() as tx:
                    now = self._lock(tx)
                    result = self._allocate(tx, profile, token, digest, now)
                if result is None:
                    raise SessionError(
                        410, "QUEUE_ENDED", "This search has ended. Start a new search."
                    )
                return result
            except (RoomCodeCollision, IdentityCollision):
                continue
        raise SessionError(
            503, "MATCHMAKING_UNAVAILABLE", "Unable to find a match. Try again."
        )

    def _allocate(
        self,
        tx: PostgresTransaction,
        profile: PlayerInput,
        token: str,
        digest: str,
        now: datetime,
    ):
        connection = tx.connection
        name = profile.display_name
        stale_rooms = connection.execute(
            """SELECT room_code FROM sessions s WHERE mode = 'PUBLIC' AND phase = 'WAITING'
               AND EXISTS (SELECT 1 FROM players p WHERE p.session_id = s.id AND NOT p.is_bot AND p.waiting_seen_at <= %s)
               ORDER BY created_at, id""",
            (now - EXPIRES,),
        ).fetchall()
        for row in stale_rooms:
            self._expire(tx, self._room(tx, row["room_code"]), now)
        previous = connection.execute(
            """SELECT s.room_code, m.player_id FROM matchmaking_requests m
               LEFT JOIN players p ON p.id = m.player_id
               LEFT JOIN sessions s ON s.id = p.session_id WHERE m.token_hash = %s""",
            (digest,),
        ).fetchone()
        if previous is not None:
            if previous["room_code"] is None:
                return None
            room = self._room(tx, previous["room_code"])
            if room.phase != Phase.WAITING:
                return None
            player = self._authenticate(tx, digest)
            return self._registration(
                room, player, token, len(tx.list_players(room.session_id))
            )
        candidate = connection.execute(
            """SELECT room_code FROM sessions s WHERE mode = 'PUBLIC' AND phase = 'WAITING'
               AND (matchmaking_starts_at IS NULL OR matchmaking_starts_at > %s)
               AND (SELECT count(*) FROM players p WHERE p.session_id = s.id AND NOT p.is_bot) < %s
               ORDER BY created_at, id LIMIT 1""",
            (now, CAPACITY),
        ).fetchone()
        player_id = str(uuid4())
        if candidate is None:
            room = Room(str(uuid4()), new_room_code(), player_id, mode="PUBLIC")
            player = Player(
                player_id, room.session_id, name, digest, avatar_id=profile.avatar_id
            )
            tx.create_room(room, player)
        else:
            room = self._room(tx, candidate["room_code"])
            seated = tx.list_players(room.session_id)
            bots = [p for p in seated if p.is_bot]
            replacement = next(
                (p for p in bots if p.display_name.casefold() == name.casefold()), None
            )
            if replacement is None and len(seated) == CAPACITY:
                replacement = bots[-1]
            if replacement is not None:
                connection.execute(
                    "DELETE FROM players WHERE id = %s", (replacement.player_id,)
                )
            player = Player(
                player_id, room.session_id, name, digest, avatar_id=profile.avatar_id
            )
            tx.add_player(player)
            self._reset(tx, room.session_id)
        connection.execute(
            "UPDATE players SET waiting_seen_at = %s WHERE id = %s", (now, player_id)
        )
        connection.execute(
            "INSERT INTO matchmaking_requests (token_hash, player_id) VALUES (%s, %s)",
            (digest, player_id),
        )
        return self._registration(
            room, player, token, len(tx.list_players(room.session_id))
        )

    def _fill_bots(self, tx: PostgresTransaction, room: Room, now: datetime) -> None:
        if not self.bot_delays:
            return
        members = tx.list_players(room.session_id)
        if len(members) >= CAPACITY:
            return
        started = tx.connection.execute(
            "SELECT created_at FROM sessions WHERE id = %s",
            (room.session_id,),
        ).fetchone()["created_at"]
        due = sum(
            now >= started + timedelta(seconds=delay) for delay in self.bot_delays
        )
        count = min(due - sum(p.is_bot for p in members), CAPACITY - len(members))
        names = {p.display_name.casefold() for p in members}
        available = [name for name in BOT_NAMES if name.casefold() not in names]
        bot_avatars: tuple[AvatarId, ...] = (
            "circuit",
            "pulse",
            "signal",
            "beacon",
            "wave",
        )
        for name in available[: max(0, count)]:
            player, _ = new_player(
                room.session_id,
                name,
                bot_avatars[BOT_NAMES.index(name) % len(bot_avatars)],
            )
            tx.add_player(replace(player, is_bot=True))
            tx.connection.execute(
                "UPDATE players SET ready = true WHERE id = %s", (player.player_id,)
            )

    def status(
        self, code: str, authorization: str | None, ready: bool | None = None
    ) -> MatchStatus:
        digest = bearer_hash(authorization)
        validate_code(code)
        with self._transaction() as tx:
            now = self._lock(tx)
            caller = self._authenticate(tx, digest)
            room = self._room(tx, code)
            self._member(caller, room)
            if room.mode != "PUBLIC":
                raise SessionError(404, "ROOM_NOT_FOUND", "Public match not found.")
            snapshot = self._status(tx, room, caller, now, ready)
        if snapshot is None:
            raise SessionError(
                410, "QUEUE_ENDED", "Your waiting seat expired. Find another match."
            )
        return snapshot

    def _status(
        self,
        tx: PostgresTransaction,
        room: Room,
        caller: Player,
        now: datetime,
        ready: bool | None,
    ):
        sid = room.session_id
        connection = tx.connection
        if room.phase == Phase.WAITING:
            if caller.player_id in self._expire(tx, room, now):
                return None
            disconnected = connection.execute(
                "UPDATE players SET ready = false WHERE session_id = %s AND NOT is_bot AND ready AND waiting_seen_at <= %s",
                (sid, now - CONNECTED),
            ).rowcount
            if disconnected or ready is False:
                connection.execute(
                    "UPDATE sessions SET matchmaking_starts_at = NULL WHERE id = %s",
                    (sid,),
                )
            connection.execute(
                "UPDATE players SET waiting_seen_at = %s WHERE id = %s",
                (now, caller.player_id),
            )
            self._fill_bots(tx, room, now)
        seats = connection.execute(
            "SELECT id, display_name, waiting_seen_at, ready, is_bot, avatar_id FROM players WHERE session_id = %s ORDER BY created_at, id",
            (sid,),
        ).fetchall()
        if room.phase == Phase.WAITING and ready is not None:
            if ready and len(seats) != CAPACITY:
                raise SessionError(
                    409,
                    "FOUR_PLAYERS_REQUIRED",
                    "Ready confirmation opens when all four seats are filled.",
                )
            connection.execute(
                "UPDATE players SET ready = %s WHERE id = %s", (ready, caller.player_id)
            )
            next(row for row in seats if str(row["id"]) == caller.player_id)[
                "ready"
            ] = ready
        players = [
            WaitingPlayer(
                player_id=str(row["id"]),
                display_name=row["display_name"],
                ready=row["ready"],
                is_bot=row["is_bot"],
                avatar_id=row["avatar_id"],
                connected=row["is_bot"]
                or (
                    row["waiting_seen_at"] is not None
                    and row["waiting_seen_at"] > now - CONNECTED
                ),
            )
            for row in seats
        ]
        ends_at = None
        if (
            room.phase == Phase.WAITING
            and len(players) == CAPACITY
            and all(p.ready and p.connected for p in players)
        ):
            ends_at = connection.execute(
                "SELECT matchmaking_starts_at FROM sessions WHERE id = %s", (sid,)
            ).fetchone()["matchmaking_starts_at"]
            if ends_at is None:
                ends_at = now + COUNTDOWN
                connection.execute(
                    "UPDATE sessions SET matchmaking_starts_at = %s WHERE id = %s",
                    (ends_at, sid),
                )
            elif ends_at <= now:
                self.initialize_game(tx, room)
                room = replace(room, phase=Phase.SABOTAGE, round=1)
                ends_at = None
        return MatchStatus(
            room_code=room.room_code,
            phase=room.phase,
            players=players,
            countdown_ends_at=ends_at,
            server_time=now,
        )

    def leave(self, code: str, authorization: str | None) -> None:
        digest = bearer_hash(authorization)
        validate_code(code)
        with self._transaction() as tx:
            self._lock(tx)
            caller = self._authenticate(tx, digest)
            room = self._room(tx, code)
            self._member(caller, room)
            self._waiting(room)
            self._remove(tx, room, [caller.player_id])


def create_matchmaking_router(service: Matchmaking, limit: AdmissionLimit) -> APIRouter:
    router = APIRouter(
        prefix="/api/sessions", tags=["matchmaking"], route_class=SessionRoute
    )

    @router.post("/matchmaking", status_code=201)
    def find_match(
        body: PlayerInput, request: Request, authorization: Authorization = None
    ) -> Registration:
        limit(request)
        return service.find(body.display_name, authorization, avatar_id=body.avatar_id)

    @router.get("/{code}/matchmaking")
    def waiting_status(code: str, authorization: Authorization = None) -> MatchStatus:
        return service.status(code, authorization)

    @router.post("/{code}/ready")
    def ready(
        code: str, body: ReadyInput, authorization: Authorization = None
    ) -> MatchStatus:
        return service.status(code, authorization, body.ready)

    @router.post("/{code}/leave", status_code=204)
    def leave(code: str, authorization: Authorization = None) -> Response:
        service.leave(code, authorization)
        return Response(status_code=204)

    return router
