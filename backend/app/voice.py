"""Authenticated in-game voice signaling. WebRTC audio stays outside this service."""

import asyncio
import base64
import hashlib
import hmac
import json
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Annotated, Literal
from urllib.request import Request, urlopen

import psycopg
from fastapi import APIRouter, Header, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from backend.app.config import Settings
from backend.app.database import Database
from backend.app.sessions.postgres import PostgresRepository
from backend.app.sessions.router import SessionRoute
from backend.app.sessions.service import (
    SessionError,
    SessionService,
    bearer_hash,
    validate_code,
)

MAX_MESSAGE_BYTES = 12288
MAX_SOCKETS = 128
# Longer than a full match, so relayed audio does not lapse between rounds.
TURN_LIFETIME = 1800
# How often an idle connection re-checks that its player may still talk.
RECHECK_SECONDS = 3
PlayerId = Annotated[
    str, Field(pattern=r"^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$")
]


class StrictMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Authenticate(StrictMessage):
    type: Literal["auth"]
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class Description(StrictMessage):
    type: Literal["offer", "answer"]
    to: PlayerId
    sdp: str = Field(min_length=8, max_length=10000)


class Candidate(StrictMessage):
    candidate: str = Field(max_length=2000, pattern=r"^candidate:")
    sdpMid: str | None = Field(default=None, max_length=50)
    sdpMLineIndex: int | None = Field(default=None, ge=0, le=1)
    usernameFragment: str | None = Field(default=None, max_length=256)


class Ice(StrictMessage):
    type: Literal["ice"]
    to: PlayerId
    candidate: Candidate


class Microphone(StrictMessage):
    type: Literal["mute"]
    muted: bool


class Ping(StrictMessage):
    type: Literal["ping"]


Incoming = TypeAdapter(
    Annotated[Description | Ice | Microphone | Ping, Field(discriminator="type")]
)


class Report(StrictMessage):
    player_id: PlayerId
    category: Literal["HARASSMENT", "HATE", "THREATS", "OTHER"]
    channel: Literal["VOICE", "TEXT"] = "VOICE"


def eligible(
    database: Database, code: str, digest: str
) -> tuple[str, str, set[str], str] | None:
    """Active humans can talk while their seat stays in the room.

    Reads the authoritative phase and membership without fetching any private gameplay data."""
    with database.connect() as connection:
        room = connection.execute(
            "SELECT id, mode FROM sessions WHERE room_code = %s FOR SHARE",
            (code,),
        ).fetchone()
        if room is None:
            return None
        peers = connection.execute(
            """SELECT id, token_hash = %s AS is_caller
               FROM players WHERE session_id = %s AND is_active AND NOT is_bot""",
            (digest, room["id"]),
        ).fetchall()
        caller = next((p["id"] for p in peers if p["is_caller"]), None)
        if caller is None:
            return None
        return (
            str(room["id"]),
            str(caller),
            {str(p["id"]) for p in peers},
            room["mode"],
        )


def ice_config(
    settings: Settings, player_id: str, *, relay_only: bool = False
) -> list[dict]:
    servers = (
        [{"urls": list(settings.voice_stun_urls)}] if settings.voice_stun_urls else []
    )
    if relay_only and settings.voice_turnix_token:
        servers.extend(turnix_ice_servers(settings))
    elif settings.voice_turn_urls:
        username = f"{int(time.time()) + TURN_LIFETIME}:codemafia-{player_id}"
        credential = base64.b64encode(
            hmac.digest(
                settings.voice_turn_secret.encode(), username.encode(), hashlib.sha1
            )
        ).decode()
        servers.append(
            {
                "urls": list(settings.voice_turn_urls),
                "username": username,
                "credential": credential,
            }
        )
    return servers


def turnix_ice_servers(settings: Settings) -> list[dict]:
    request = Request(
        "https://turnix.io/api/v1/credentials/ice",
        data=json.dumps({"ttl": TURN_LIFETIME}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    request.add_unredirected_header(
        "Authorization", f"Bearer {settings.voice_turnix_token}"
    )
    try:
        with urlopen(request, timeout=4) as response:
            body = json.loads(response.read(32768))
        servers = []
        turn = False
        for item in body["iceServers"]:
            urls = item["urls"]
            urls = [urls] if isinstance(urls, str) else urls
            entry = {
                "urls": [
                    url
                    for url in urls
                    if url.startswith(("stun:", "stuns:", "turn:", "turns:"))
                ]
            }
            if any(url.startswith(("turn:", "turns:")) for url in entry["urls"]):
                username, credential = item["username"], item["credential"]
                if not all(
                    isinstance(value, str) and value for value in (username, credential)
                ):
                    raise ValueError()
                entry.update(username=username, credential=credential)
                turn = True
            if entry["urls"]:
                servers.append(entry)
        if not turn:
            raise ValueError()
        return servers
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        raise RuntimeError("Managed TURN credentials are unavailable.") from None


async def receive(websocket: WebSocket) -> str:
    message = await websocket.receive()
    if message["type"] == "websocket.disconnect":
        raise WebSocketDisconnect()
    text = message.get("text")
    if text is None or len(text.encode()) > MAX_MESSAGE_BYTES:
        raise ValueError("Invalid signaling frame.")
    return text


@dataclass(eq=False)
class Peer:
    socket: WebSocket
    muted: bool = True
    ready: bool = False
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def send(self, payload: dict) -> None:
        async with self.send_lock:
            await asyncio.wait_for(self.socket.send_json(payload), 3)


async def close(websocket: WebSocket, code: int) -> None:
    try:
        await asyncio.wait_for(websocket.close(code), 3)
    except (RuntimeError, WebSocketDisconnect, TimeoutError, OSError):
        pass


async def notify(peer: Peer, payload: dict) -> bool:
    try:
        await peer.send(payload)
        return True
    except (RuntimeError, WebSocketDisconnect, TimeoutError, OSError):
        return False


def audio_only(sdp: str, relay_only: bool) -> bool:
    lines = sdp.splitlines()
    media = [line for line in lines if line.startswith("m=")]
    if (
        not lines
        or lines[0] != "v=0"
        or len(media) != 1
        or not media[0].startswith("m=audio ")
    ):
        return False
    return not relay_only or all(
        " typ relay " in f"{line} " for line in lines if line.startswith("a=candidate:")
    )


class VoiceSignaling:
    """One ASGI process per deployment. Each match has a separate registry."""

    def __init__(self, database: Database, settings: Settings):
        self.database = database
        self.settings = settings
        self.rooms: dict[str, dict[str, Peer]] = {}
        self.sockets = 0
        self.registration = asyncio.Lock()
        self.managed_credentials: dict[str, tuple[float, list[dict]]] = {}

    async def credentials(self, player_id: str, relay_only: bool) -> list[dict]:
        if not (relay_only and self.settings.voice_turnix_token):
            return ice_config(self.settings, player_id)
        now = time.monotonic()
        cached = self.managed_credentials.get(player_id)
        if cached and cached[0] > now:
            return cached[1]
        servers = await asyncio.to_thread(
            ice_config, self.settings, player_id, relay_only=True
        )
        self.managed_credentials = {
            player: entry
            for player, entry in self.managed_credentials.items()
            if entry[0] > now
        }
        if len(self.managed_credentials) < 512:
            self.managed_credentials[player_id] = (now + TURN_LIFETIME / 2, servers)
        return servers

    async def connect(self, ws: WebSocket, code: str) -> None:
        if (
            not self.settings.voice_enabled
            or ws.headers.get("origin") not in self.settings.cors_origins
        ):
            await close(ws, 1008)
            return
        if self.sockets >= MAX_SOCKETS:
            await close(ws, 1013)
            return
        self.sockets += 1
        group = None
        key = None
        self_id = None
        close_code = 1008
        peer = Peer(ws)
        try:
            validate_code(code)
            await ws.accept()
            auth = Authenticate.model_validate_json(
                await asyncio.wait_for(receive(ws), 5)
            )
            digest = bearer_hash(f"Bearer {auth.token}")
            state = await asyncio.to_thread(eligible, self.database, code, digest)
            if (
                state is None
                or len(state[2]) < 2
                or not self.settings.voice_available(state[3])
            ):
                return
            key, self_id, allowed, mode = state
            relay_only = self.settings.relay_only(mode)
            try:
                servers = await self.credentials(self_id, relay_only)
            except RuntimeError:
                await notify(peer, {"type": "relay_unavailable"})
                return
            if relay_only and self.settings.voice_turnix_token:
                current = await asyncio.to_thread(eligible, self.database, code, digest)
                if current is None or len(current[2]) < 2:
                    return
                allowed = current[2]
            async with self.registration:
                group = self.rooms.setdefault(key, {})
                previous = group.get(self_id)
                group[self_id] = peer
                if previous:
                    await close(previous.socket, 4001)
                    await self.broadcast(
                        group, self_id, {"type": "left", "player_id": self_id}
                    )
                await peer.send(
                    {
                        "type": "welcome",
                        "player_id": self_id,
                        "peers": [
                            {"player_id": pid, "muted": other.muted}
                            for pid, other in group.copy().items()
                            if pid != self_id and pid in allowed and other.ready
                        ],
                        "ice_servers": servers,
                        "relay_only": relay_only,
                    }
                )
                peer.ready = True
                await self.broadcast(
                    group,
                    self_id,
                    {"type": "joined", "player_id": self_id, "muted": True},
                )
            await self.run(ws, code, digest, key, group, self_id, peer, relay_only)
        except psycopg.Error:
            # Temporary: tells the browser it may reconnect by itself.
            close_code = 1011
        except (
            WebSocketDisconnect,
            ValidationError,
            ValueError,
            SessionError,
            TimeoutError,
            RuntimeError,
            OSError,
        ):
            # Never include auth frames, SDP, ICE addresses or backend errors in logs.
            pass
        finally:
            if group is not None and group.get(self_id) is peer:
                del group[self_id]
                if not group:
                    self.rooms.pop(key, None)
                else:
                    await self.broadcast(
                        group, self_id, {"type": "left", "player_id": self_id}
                    )
            self.sockets -= 1
            await close(ws, close_code)

    async def run(self, ws, code, digest, key, group, player_id, peer, relay_only):
        # The receive task survives periodic eligibility checks. Cancel it when revoked.
        pending = asyncio.create_task(receive(ws))
        frames = deque()
        try:
            while group.get(player_id) is peer:
                done, _ = await asyncio.wait({pending}, timeout=RECHECK_SECONDS)
                if done:
                    now = time.monotonic()
                    while frames and frames[0] <= now - 10:
                        frames.popleft()
                    if len(frames) >= 80:
                        await close(ws, 1008)
                        return
                    frames.append(now)
                    message = Incoming.validate_json(pending.result())
                else:
                    message = None
                state = await asyncio.to_thread(eligible, self.database, code, digest)
                if (
                    state is None
                    or len(state[2]) < 2
                    or group.get(player_id) is not peer
                ):
                    await notify(peer, {"type": "ended"})
                    return
                if not done:
                    continue
                pending = asyncio.create_task(receive(ws))
                if isinstance(message, Ping):
                    await peer.send({"type": "pong"})
                    continue
                if isinstance(message, Microphone):
                    peer.muted = message.muted
                    await self.broadcast(
                        group,
                        player_id,
                        {
                            "type": "mute",
                            "player_id": player_id,
                            "muted": message.muted,
                        },
                    )
                    continue
                recipient = group.get(message.to)
                if (
                    recipient is None
                    or not recipient.ready
                    or recipient is peer
                    or message.to not in state[2]
                ):
                    # Late candidates commonly target a peer who just refreshed.
                    await peer.send({"type": "unavailable", "player_id": message.to})
                    continue
                if isinstance(message, Description) and not audio_only(
                    message.sdp, relay_only
                ):
                    return
                if (
                    isinstance(message, Ice)
                    and relay_only
                    and (" typ relay " not in f"{message.candidate.candidate} ")
                ):
                    continue
                payload = message.model_dump(exclude={"to"}, exclude_none=True)
                await notify(recipient, {**payload, "from": player_id})
        finally:
            pending.cancel()
            await asyncio.gather(pending, return_exceptions=True)

    @staticmethod
    async def broadcast(group: dict[str, Peer], sender: str, payload: dict) -> None:
        await asyncio.gather(
            *(
                notify(other, payload)
                for pid, other in group.copy().items()
                if pid != sender and other.ready
            )
        )


def create_voice_router(database: Database, settings: Settings) -> APIRouter:
    router = APIRouter(prefix="/api/sessions", tags=["voice"], route_class=SessionRoute)
    signaling = VoiceSignaling(database, settings)
    sessions = SessionService(PostgresRepository(database))

    @router.websocket("/{code}/voice")
    async def voice(ws: WebSocket, code: str) -> None:
        await signaling.connect(ws, code)

    @router.post("/{code}/voice/reports", status_code=201)
    def report(
        code: str, body: Report, authorization: Annotated[str | None, Header()] = None
    ) -> dict:
        digest = bearer_hash(authorization)
        validate_code(code)
        with sessions._transaction() as tx:
            room = sessions._room(tx, code, lock="shared")
            caller = sessions._authenticate(tx, digest)
            sessions._member(caller, room)
            target_name = next(
                (
                    p.display_name
                    for p in tx.list_players(room.session_id)
                    if p.player_id == body.player_id and not p.is_bot
                ),
                None,
            )
            if target_name is None and body.channel == "TEXT":
                author = tx.connection.execute(
                    """SELECT sender_name FROM chat_messages
                       WHERE session_id = %s AND player_id = %s AND NOT sender_is_bot
                       ORDER BY id DESC LIMIT 1""",
                    (room.session_id, body.player_id),
                ).fetchone()
                if author:
                    target_name = author["sender_name"]
            if caller.player_id == body.player_id or target_name is None:
                raise SessionError(
                    422, "INVALID_REPORT_TARGET", "Choose another player in this match."
                )
            tx.connection.execute(
                """INSERT INTO voice_reports (session_id, reporter_id, reported_id, category,
                                              channel, reporter_name, reported_name)
                   VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING""",
                (
                    room.session_id,
                    caller.player_id,
                    body.player_id,
                    body.category,
                    body.channel,
                    caller.display_name,
                    target_name,
                ),
            )
        return {"received": True}

    return router
