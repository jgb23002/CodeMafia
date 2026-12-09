"""Validated transport models and explicit response allowlists for challenges."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.app.sessions.repository import Phase

ChallengeType = Literal["CODING", "ESCAPE"]
ChallengeStatus = Literal["OPEN", "SOLVED", "CLOSED"]
Winner = Literal["NON_MAFIA", "MAFIA"]


class AnswerInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    challenge_id: str = Field(min_length=1, max_length=20)
    # Length is checked after trimming in the service (INVALID_ANSWER).
    answer: str = Field(max_length=4000)
    # Optional precondition: the round the client is answering in (stale clients get 409).
    round: int | None = Field(default=None, ge=1, le=5)


AnswerType = Literal["TEXT", "NUMBER", "CHOICE"]
TryRule = Literal["PER_PLAYER", "TEAM_SHARED"]


class ChallengeOption(BaseModel):
    id: str
    text: str


class PublicChallenge(BaseModel):
    challenge_id: str
    type: ChallengeType
    prompt: str
    status: ChallengeStatus
    attempts_left: int
    # Added for Gabriella's challenge formats (all optional; plain text challenges leave them empty).
    answer_type: AnswerType = "TEXT"
    title: str | None = None
    background: str | None = None
    code: str | None = None
    options: list[ChallengeOption] | None = None
    hint: str | None = None
    category: str | None = None
    difficulty: str | None = None
    # Only once nobody can answer the challenge anymore (solved or closed).
    explanation: str | None = None
    correct_answer: str | None = None
    # TEAM_SHARED try rule only: the team's remaining tries.
    tries_left: int | None = None
    you_tried: bool = False


class ChallengeBoard(BaseModel):
    room_code: str
    phase: Phase
    round: int
    solved_count: int
    escape_target: int
    total_challenges: int
    deadline: str | None
    seconds_remaining: int | None
    challenges: list[PublicChallenge]
    try_rule: TryRule = "PER_PLAYER"
    # Set while a HIDE_CLUE sabotage masks the escape prompt (UTC ISO timestamp).
    clue_hidden_until: str | None = None
    winner: Winner | None


class AnswerResult(BaseModel):
    challenge_id: str
    correct: bool
    solved_count: int
    escape_target: int
    attempts_left: int
    tries_left: int | None = None
    already_solved: bool = False
    penalty_seconds: int
    deadline: str | None
    seconds_remaining: int | None
    phase: Phase
    winner: Winner | None
