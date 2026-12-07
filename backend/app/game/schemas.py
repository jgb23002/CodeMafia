"""Transport models for the synchronized game snapshot and player actions.

Response models are explicit allowlists: no tokens, answer keys, other players'
roles or individual votes are ever serialized here.
"""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.app.matches import Winner, WinReason
from backend.app.sabotage import SabotageAction
from backend.app.sessions.repository import DEFAULT_AVATAR, AvatarId, Phase, Role

from .role_abilities import AbilityAction, Availability


class VoteInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    # The round the client believes it is voting in. A stale client is rejected.
    round: int = Field(ge=1, le=5)
    candidate_player_id: str | None = Field(default=None, min_length=1, max_length=64)
    # Abstaining is explicit, so a missing candidate is an error and never a skipped vote.
    abstain: bool = False

    @model_validator(mode="after")
    def one_choice(self):
        if self.abstain == (self.candidate_player_id is not None):
            raise ValueError("Choose a candidate or abstain.")
        return self


class ReadyInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    round: int = Field(ge=1, le=5)
    ready: bool


class ChatInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    client_id: UUID
    # Length is checked after cleaning in the service (INVALID_MESSAGE).
    text: str = Field(max_length=2000, strict=True)


class SabotageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    round: int = Field(ge=1, le=5, strict=True)
    action: SabotageAction


class RoleAbilityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    round: int = Field(ge=1, le=5, strict=True)
    action: AbilityAction
    request_id: UUID
    target_player_id: UUID | None = None

    @model_validator(mode="after")
    def check_target(self):
        if (self.action == AbilityAction.INVESTIGATE) != (
            self.target_player_id is not None
        ):
            raise ValueError("Only an investigation requires a target player.")
        return self


class InvestigationResult(BaseModel):
    player_id: str
    display_name: str
    is_mafia: bool


class AbilityReceipt(BaseModel):
    action: AbilityAction
    round: int
    investigation: InvestigationResult | None = None
    seconds_added: int | None = None


class PrivateAbilityStatus(BaseModel):
    remaining: Literal[0, 1]
    options: dict[AbilityAction, Availability]
    eligible_target_ids: tuple[str, ...]
    last_use: AbilityReceipt | None


class SystemEvent(BaseModel):
    round: int
    action: Literal["RECOVER_CLUE", "RESTORE_TIME", "EXTEND_TIME"]


class GamePlayer(BaseModel):
    player_id: str
    display_name: str
    is_host: bool
    is_active: bool
    connected: bool
    is_bot: bool = False
    avatar_id: AvatarId = DEFAULT_AVATAR


class MyPlayer(BaseModel):
    player_id: str
    display_name: str
    is_host: bool
    is_active: bool
    role: Role


class VotingStatus(BaseModel):
    """Aggregate only: who voted for whom stays private.

    votes_cast counts completed ballots, including abstentions. A caller who
    has_voted without a my_vote abstained.
    """

    votes_cast: int
    eligible_voters: int
    has_voted: bool
    my_vote: str | None
    can_eliminate: bool
    threshold: int


class DiscussionStatus(BaseModel):
    """Skip Discussion progress. Bots never hold up the human players."""

    ready_count: int
    eligible_players: int
    is_ready: bool


class Solve(BaseModel):
    """A validated first solve. Public: it carries no answer and no role."""

    challenge_id: str
    player_id: str
    points: int


class SabotageStatus(BaseModel):
    """Present only in the Mafia player's own snapshot."""

    remaining: int
    used_this_round: SabotageAction | None
    can_act: bool


class RoundEffects(BaseModel):
    """Public effects in the current round (everyone can observe them in play)."""

    time_reduced: bool
    clue_hidden_until: str | None


class RoundOutcome(BaseModel):
    round: int
    votes_cast: int
    abstentions: int
    eliminated_player_id: str | None
    elimination_round: bool


class GameResult(BaseModel):
    winner: Winner
    reason: WinReason


class GameSnapshot(BaseModel):
    room_code: str
    state_version: int
    phase: Phase
    round: int
    final_round: Literal[5]
    phase_started_at: str | None
    phase_deadline: str | None
    seconds_remaining: int | None
    server_time: str
    solved_count: int
    escape_target: int
    solves: list[Solve]
    # Newest chat message in this room; clients fetch chat only when it grows.
    chat_last_id: int
    voice_enabled: bool
    me: MyPlayer
    players: list[GamePlayer]
    discussion: DiscussionStatus | None
    voting: VotingStatus | None
    sabotage: SabotageStatus | None
    role_ability: PrivateAbilityStatus | None
    system_events: list[SystemEvent]
    effects: RoundEffects
    last_round: RoundOutcome | None
    result: GameResult | None


class VoteAccepted(BaseModel):
    accepted: Literal[True]
    round: int
    phase: Phase
    state_version: int


class ReadyAccepted(BaseModel):
    accepted: Literal[True]
    round: int
    ready: bool
    phase: Phase
    state_version: int


class ChatMessage(BaseModel):
    message_id: int
    player_id: str | None
    display_name: str | None
    avatar_id: AvatarId | None
    is_bot: bool
    text: str
    sent_at: str


class ChatPlayer(BaseModel):
    player_id: str
    display_name: str
    avatar_id: AvatarId
    is_bot: bool
    is_active: bool


class ChatHistory(BaseModel):
    messages: list[ChatMessage]
    players: list[ChatPlayer]
    can_send: bool
    voice_enabled: bool


class SabotageAccepted(BaseModel):
    accepted: Literal[True]
    round: int
    action: SabotageAction
    remaining_sabotages: int
    state_version: int
