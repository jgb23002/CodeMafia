"""Validated transport models and explicit response allowlists."""

import unicodedata
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_validator

from backend.app.decks import DECK_IDS, STANDARD

from .repository import DEFAULT_AVATAR, AvatarId, Phase, Role


class PlayerInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    display_name: str
    avatar_id: AvatarId = DEFAULT_AVATAR

    @field_validator("display_name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        value = value.strip()
        if not 1 <= len(value) <= 40:
            raise ValueError("Display name must contain 1 to 40 characters.")
        if any(unicodedata.category(char).startswith("C") for char in value):
            raise ValueError(
                "Display name must not contain control or format characters."
            )
        return value


class CreateRoomInput(PlayerInput):
    challenge_deck: str = STANDARD

    @field_validator("challenge_deck")
    @classmethod
    def validate_deck(cls, value: str) -> str:
        if value not in DECK_IDS:
            raise ValueError("Unknown challenge deck.")
        return value


class ChallengeDeck(BaseModel):
    id: str
    name: str
    description: str


class ChallengeDecks(BaseModel):
    """Decks a host can choose for a private room. Public matches always use STANDARD."""

    decks: list[ChallengeDeck]


class StartInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Registration(BaseModel):
    session_id: str
    room_code: str
    player_id: str
    player_token: str
    is_host: bool
    phase: Literal[Phase.WAITING]
    player_count: int


class LobbyPlayer(BaseModel):
    player_id: str
    display_name: str
    is_host: bool
    is_active: bool
    is_bot: bool = False
    avatar_id: AvatarId = DEFAULT_AVATAR


class Lobby(BaseModel):
    room_code: str
    phase: Phase
    host_player_id: str
    players: list[LobbyPlayer]
    player_count: int
    capacity: Literal[4]
    challenge_deck: str = STANDARD
    challenge_deck_name: str = "Classic"


class StartedGame(BaseModel):
    room_code: str
    phase: Literal[Phase.SABOTAGE]
    round: Literal[1]
    player_count: Literal[4]
    my_role: Role


class PrivateState(BaseModel):
    """Caller-scoped allowlist; never serialize the session's assignment map."""

    room_code: str
    phase: Phase
    round: int
    my_player_id: str
    my_role: Role | None
