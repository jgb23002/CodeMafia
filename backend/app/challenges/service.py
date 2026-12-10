"""Server-owned challenge rules: serve each round's pair, check answers, track escape.

Policy from API.md section 6: answers are compared after normalizing (capitals
ignored, numbers by value, see matching.py), each player has three attempts per challenge, a wrong answer
takes 15 seconds off the round's shared deadline, and eight unique solves end the
match with a NON_MAFIA escape. Answer keys and submitted answers are never returned.

Gabriella's challenge section (Dec 2026): challenges may be multiple choice or numbers
(formats.py); a wrong-format answer is refused before it counts. With the PROPOSED try rule
``TEAM_SHARED`` (setting CODEMAFIA_CHALLENGE_TRY_RULE, off by default) the whole team shares
2 tries on multiple choice and 3 on other questions, each player gets 1 try per challenge,
and a correct answer to an already-solved challenge gets a positive reply but never counts
twice. The default ``PER_PLAYER`` keeps the team's rule above.
"""

import math
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from backend.app.matches import ESCAPE_TARGET, Winner
from backend.app.sessions.repository import (
    Phase,
    Player,
    RepositoryError,
    Room,
    StateConflict,
)
from backend.app.sessions.service import SessionError, bearer_hash, validate_code

from .formats import answer_type, format_problem, public_details
from .matching import answer_matches
from .repository import ChallengeRecord, ChallengeRepository, ChallengeTransaction

CHALLENGE_SECONDS = 120
WRONG_ANSWER_PENALTY_SECONDS = 15
MAX_ATTEMPTS = 3
TOTAL_CHALLENGES = 10
MAX_ANSWER_LENGTH = 2000
ESCAPE_WINNER = Winner.NON_MAFIA.value
# Try rules. PER_PLAYER is the team's rule; TEAM_SHARED is Gabriella's PROPOSED rule.
PER_PLAYER = "PER_PLAYER"
TEAM_SHARED = "TEAM_SHARED"
TRY_RULES = (PER_PLAYER, TEAM_SHARED)
TEAM_TRIES = {"CHOICE": 2, "NUMBER": 3, "TEXT": 3}
SHARED_TRIES_PER_PLAYER = 1
HIDDEN_CLUE_PROMPT = (
    "This clue is hidden by a sabotage. It will be revealed shortly — "
    "work on the coding challenge meanwhile."
)


def utc_now() -> datetime:
    return datetime.now(UTC)


class ChallengeService:
    def __init__(
        self,
        repository: ChallengeRepository,
        *,
        clock: Callable[[], datetime] = utc_now,
        challenge_seconds: int = CHALLENGE_SECONDS,
        try_rule: str = PER_PLAYER,
    ):
        if try_rule not in TRY_RULES:
            raise ValueError("Unknown challenge try rule.")
        self.repository = repository
        self.clock = clock
        self.challenge_seconds = challenge_seconds
        self.try_rule = try_rule

    # ---- shared checks -------------------------------------------------

    @contextmanager
    def _transaction(self) -> Iterator[ChallengeTransaction]:
        try:
            with self.repository.transaction() as transaction:
                yield transaction
        except StateConflict:
            raise SessionError(
                409, "STATE_CONFLICT", "The room state changed. Refresh and retry."
            ) from None
        except RepositoryError:
            raise SessionError(
                500, "PERSISTENCE_ERROR", "Unable to persist the challenge operation."
            ) from None

    @staticmethod
    def _room_and_player(
        tx: ChallengeTransaction, code: str, digest: str
    ) -> tuple[Room, Player]:
        player = tx.find_player_by_token_hash(digest)
        if player is None:
            raise SessionError(401, "UNAUTHORIZED", "A valid player token is required.")
        # Exclusive: the round timer may be created or shortened in this request.
        room = tx.get_room(code, lock="exclusive")
        if room is None:
            raise SessionError(404, "ROOM_NOT_FOUND", "Room not found.")
        if player.session_id != room.session_id:
            raise SessionError(
                403, "NOT_ROOM_MEMBER", "This player does not belong to the room."
            )
        if room.phase == Phase.WAITING:
            raise SessionError(409, "GAME_NOT_STARTED", "The game has not started yet.")
        return room, player

    def _deadline(self, tx: ChallengeTransaction, room: Room) -> datetime | None:
        """The round's shared deadline, started on first use in the CHALLENGE phase."""
        deadline = tx.get_deadline(room.session_id, room.round)
        if deadline is None and room.phase == Phase.CHALLENGE:
            deadline = self.clock() + timedelta(seconds=self.challenge_seconds)
            tx.set_deadline(room.session_id, room.round, deadline)
        return deadline

    def _seconds_left(self, deadline: datetime | None) -> int | None:
        if deadline is None:
            return None
        return max(0, math.ceil((deadline - self.clock()).total_seconds()))

    # ---- public operations ---------------------------------------------

    def board(self, code: str, authorization: str | None) -> dict:
        digest = bearer_hash(authorization)
        validate_code(code)
        with self._transaction() as tx:
            room, player = self._room_and_player(tx, code, digest)
            deadline = self._deadline(tx, room)
            seconds_left = self._seconds_left(deadline)
            completed = tx.completed_challenges(room.session_id)
            attempts = tx.attempt_counts(room.session_id, player.player_id)
            hidden_until = (
                tx.clue_hidden_until(room.session_id, room.round)
                if room.phase == Phase.CHALLENGE
                else None
            )
            if hidden_until is not None and hidden_until <= self.clock():
                hidden_until = None
            accepting = (
                room.phase == Phase.CHALLENGE
                and seconds_left is not None
                and seconds_left > 0
            )
            shared = self.try_rule == TEAM_SHARED
            team_used = tx.challenge_attempt_counts(room.session_id) if shared else {}
            challenges = []
            for challenge in tx.round_challenges(room.round, room.challenge_deck):
                cid = challenge.challenge_id
                mine = attempts.get(cid, 0)
                limit = self._team_tries(challenge)
                out_of_team_tries = shared and team_used.get(cid, 0) >= limit
                status = (
                    "SOLVED"
                    if cid in completed
                    else "OPEN"
                    if accepting and not out_of_team_tries
                    else "CLOSED"
                )
                clue_hidden = hidden_until is not None and challenge.kind == "ESCAPE"
                card = {
                    "challenge_id": cid,
                    "type": challenge.kind,
                    "prompt": (
                        "This prompt is available only while the challenge is open."
                        if not accepting
                        else HIDDEN_CLUE_PROMPT
                        if clue_hidden
                        else challenge.prompt
                    ),
                    "status": status,
                    "attempts_left": (
                        (
                            0
                            if mine >= SHARED_TRIES_PER_PLAYER or status != "OPEN"
                            else 1
                        )
                        if shared
                        else max(0, MAX_ATTEMPTS - mine)
                    ),
                    "tries_left": max(0, limit - team_used.get(cid, 0))
                    if shared
                    else None,
                    "you_tried": mine > 0,
                }
                if accepting:
                    # Display fields only while the phase is open (same as the prompt);
                    # the explanation and correct answer once nobody can answer it.
                    card |= public_details(
                        challenge.answer_key,
                        reveal=status != "OPEN",
                        clue_hidden=clue_hidden,
                    )
                else:
                    card["answer_type"] = answer_type(challenge.answer_key)
                challenges.append(card)
            response = {
                "room_code": room.room_code,
                "phase": room.phase.value,
                "round": room.round,
                "solved_count": len(completed),
                "escape_target": ESCAPE_TARGET,
                "total_challenges": TOTAL_CHALLENGES,
                "deadline": deadline.isoformat() if deadline else None,
                "seconds_remaining": seconds_left,
                "challenges": challenges,
                "try_rule": self.try_rule,
                "clue_hidden_until": hidden_until.isoformat() if hidden_until else None,
                "winner": (
                    tx.get_winner(room.session_id)
                    if room.phase == Phase.GAME_OVER
                    else None
                ),
            }
        return response

    def answer(
        self,
        code: str,
        authorization: str | None,
        challenge_id: str,
        answer: str,
        expected_round: int | None = None,
    ) -> dict:
        digest = bearer_hash(authorization)
        validate_code(code)
        submitted = answer.strip()
        if not 1 <= len(submitted) <= MAX_ANSWER_LENGTH:
            raise SessionError(
                422, "INVALID_ANSWER", "Answers must contain 1 to 2000 characters."
            )
        with self._transaction() as tx:
            room, player = self._room_and_player(tx, code, digest)
            return self.answer_locked(
                tx,
                room,
                player.player_id,
                player.is_active,
                challenge_id,
                submitted,
                expected_round,
                at=self.clock(),
            )

    def answer_locked(
        self,
        tx: ChallengeTransaction,
        room: Room,
        player_id: str,
        is_active: bool,
        challenge_id: str,
        submitted: str,
        expected_round: int | None,
        *,
        at: datetime,
        bot: bool = False,
    ) -> dict:
        """Validate and record an attempt under the same room lock for every actor."""
        if expected_round is not None and expected_round != room.round:
            raise SessionError(
                409,
                "STALE_STATE",
                "The game has moved on. Refresh to see the current round.",
            )
        if room.phase != Phase.CHALLENGE:
            raise SessionError(
                409,
                "WRONG_PHASE",
                "Answers are only accepted in the challenge phase.",
            )
        if not is_active:
            raise SessionError(
                403, "PLAYER_ELIMINATED", "Eliminated players cannot answer."
            )
        challenge = tx.get_challenge(challenge_id)
        if (
            challenge is None
            or challenge.round != room.round
            or challenge.deck != room.challenge_deck
        ):
            raise SessionError(
                404, "CHALLENGE_NOT_FOUND", "That challenge is not in this round."
            )
        problem = format_problem(challenge.answer_key, submitted)
        if problem is not None and not bot:
            # Wrong format (e.g. "six" for a number): refused, no try used, no penalty.
            raise SessionError(422, "INVALID_ANSWER", problem)
        shared = self.try_rule == TEAM_SHARED
        completed = tx.completed_challenges(room.session_id)
        if challenge.challenge_id in completed:
            if shared and problem is None and self._check(challenge, submitted):
                deadline = self._deadline(tx, room)
                if deadline is None or deadline <= at:
                    raise SessionError(
                        409, "TIME_EXPIRED", "Time is up for this round's challenges."
                    )
                return self._already_solved(
                    tx,
                    room,
                    player_id,
                    challenge,
                    completed,
                    deadline,
                    "Computer-controlled attempt" if bot else submitted,
                )
            raise SessionError(
                409, "CHALLENGE_RESOLVED", "This challenge is already solved."
            )
        deadline = self._deadline(tx, room)
        if deadline is None or deadline <= at:
            raise SessionError(
                409, "TIME_EXPIRED", "Time is up for this round's challenges."
            )
        used = tx.attempt_counts(room.session_id, player_id).get(
            challenge.challenge_id, 0
        )
        limit = self._team_tries(challenge)
        team_used = 0
        if shared:
            if used >= SHARED_TRIES_PER_PLAYER:
                raise SessionError(
                    409,
                    "ALREADY_TRIED",
                    "You already used your try on this challenge. A teammate can still answer.",
                )
            team_used = tx.challenge_attempt_counts(room.session_id).get(
                challenge.challenge_id, 0
            )
            if team_used >= limit:
                raise SessionError(
                    409,
                    "ATTEMPT_LIMIT",
                    "Your team used all its tries on this challenge.",
                )
        elif used >= MAX_ATTEMPTS:
            raise SessionError(
                409, "ATTEMPT_LIMIT", "No attempts left for this challenge."
            )
        correct = problem is None and self._check(challenge, submitted)
        tx.record_attempt(
            str(uuid4()),
            room.session_id,
            player_id,
            challenge.challenge_id,
            "Computer-controlled attempt" if bot else submitted,
            correct,
        )
        tx.bump_version(room.session_id)
        penalty = 0
        phase = room.phase
        winner = None
        if correct:
            tx.complete_challenge(room.session_id, challenge.challenge_id, player_id)
            completed = completed | {challenge.challenge_id}
            if len(completed) >= ESCAPE_TARGET:
                tx.finish_escape(room.session_id, len(completed), room.round)
                phase, winner = Phase.GAME_OVER, ESCAPE_WINNER
        else:
            penalty = WRONG_ANSWER_PENALTY_SECONDS
            deadline = max(at, deadline - timedelta(seconds=penalty))
            tx.set_deadline(room.session_id, room.round, deadline)
        response = {
            "challenge_id": challenge.challenge_id,
            "correct": correct,
            "solved_count": len(completed),
            "escape_target": ESCAPE_TARGET,
            "attempts_left": 0 if shared else MAX_ATTEMPTS - used - 1,
            "tries_left": limit - team_used - 1 if shared else None,
            "already_solved": False,
            "penalty_seconds": penalty,
            "deadline": deadline.isoformat(),
            "seconds_remaining": self._seconds_left(deadline),
            "phase": phase.value,
            "winner": winner,
        }
        return response

    def _already_solved(
        self, tx, room, player_id, challenge, completed, deadline, recorded_answer
    ) -> dict:
        """TEAM_SHARED: a correct answer after a teammate solved it is confirmed, never counted."""
        tx.record_attempt(
            str(uuid4()),
            room.session_id,
            player_id,
            challenge.challenge_id,
            recorded_answer,
            True,
        )
        tx.bump_version(room.session_id)
        return {
            "challenge_id": challenge.challenge_id,
            "correct": True,
            "solved_count": len(completed),
            "escape_target": ESCAPE_TARGET,
            "attempts_left": 0,
            "tries_left": None,
            "already_solved": True,
            "penalty_seconds": 0,
            "deadline": deadline.isoformat(),
            "seconds_remaining": self._seconds_left(deadline),
            "phase": room.phase.value,
            "winner": None,
        }

    @staticmethod
    def _team_tries(challenge: ChallengeRecord) -> int:
        return TEAM_TRIES[answer_type(challenge.answer_key)]

    @staticmethod
    def _check(challenge: ChallengeRecord, submitted: str) -> bool:
        """Compare text only; submitted code is never executed."""
        return answer_matches(challenge.answer_key, submitted)
