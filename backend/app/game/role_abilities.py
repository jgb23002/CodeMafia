"""Authoritative eligibility and effects, evaluated while holding the room lock."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum
from typing import TYPE_CHECKING

from backend.app.sessions.repository import Phase, Role, Room
from backend.app.sessions.service import SessionError

from .rules import FIRST_ELIMINATION_ROUND

if TYPE_CHECKING:
    from .postgres import GamePlayerRecord, PostgresGameTransaction

EMERGENCY_SECONDS = 15


class AbilityAction(StrEnum):
    INVESTIGATE = "INVESTIGATE"
    RECOVER_CLUE = "RECOVER_CLUE"
    RESTORE_TIME = "RESTORE_TIME"
    EXTEND_TIME = "EXTEND_TIME"


class Availability(StrEnum):
    AVAILABLE = "AVAILABLE"
    ELIMINATED = "ELIMINATED"
    FINISHED = "FINISHED"
    USED = "USED"
    LOCKED_ROUND = "LOCKED_ROUND"
    WRONG_PHASE = "WRONG_PHASE"
    NO_TARGET = "NO_TARGET"
    NO_SABOTAGE = "NO_SABOTAGE"
    CHALLENGE_CLOSED = "CHALLENGE_CLOSED"


ROLE_ACTIONS = {
    Role.DETECTIVE: (AbilityAction.INVESTIGATE,),
    Role.HACKER: (AbilityAction.RECOVER_CLUE, AbilityAction.RESTORE_TIME),
    Role.CIVILIAN: (AbilityAction.EXTEND_TIME,),
}
ERRORS = {
    Availability.ELIMINATED: (
        403,
        "PLAYER_ELIMINATED",
        "Eliminated players cannot use abilities.",
    ),
    Availability.FINISHED: (409, "ABILITY_GAME_OVER", "The match has ended."),
    Availability.USED: (
        409,
        "ABILITY_USED",
        "You have already used your ability this match.",
    ),
    Availability.LOCKED_ROUND: (
        409,
        "ABILITY_LOCKED",
        "Investigation unlocks in Round 3.",
    ),
    Availability.WRONG_PHASE: (
        409,
        "WRONG_PHASE",
        "This ability is unavailable in the current phase.",
    ),
    Availability.NO_TARGET: (
        409,
        "ABILITY_TARGET",
        "Choose another active player in your room.",
    ),
    Availability.NO_SABOTAGE: (
        409,
        "ABILITY_NO_SABOTAGE",
        "There is no eligible sabotage to reverse.",
    ),
    Availability.CHALLENGE_CLOSED: (
        409,
        "ABILITY_CHALLENGE_CLOSED",
        "The challenge timer is no longer active.",
    ),
}


@dataclass(frozen=True)
class AbilityUse:
    action: AbilityAction
    round: int
    request_id: str
    target_id: str | None = None
    target_name: str | None = None
    target_is_mafia: bool | None = None
    seconds_added: int | None = None


@dataclass(frozen=True)
class AbilityOptions:
    actions: dict[AbilityAction, Availability]
    targets: tuple[str, ...] = ()
    deadline: datetime | None = None
    restorable_seconds: int = 0


def options(
    tx: "PostgresGameTransaction",
    room: Room,
    actor: "GamePlayerRecord",
    role: Role,
    last_use: AbilityUse | None,
    at: datetime,
    players: list["GamePlayerRecord"],
) -> AbilityOptions:
    actions = ROLE_ACTIONS.get(role, ())
    if not actions:
        return AbilityOptions({})
    reason = None
    if not actor.is_active:
        reason = Availability.ELIMINATED
    elif room.phase == Phase.GAME_OVER:
        reason = Availability.FINISHED
    elif last_use:
        reason = Availability.USED
    if reason:
        return AbilityOptions(dict.fromkeys(actions, reason))

    if role == Role.DETECTIVE:
        if room.round < FIRST_ELIMINATION_ROUND:
            return AbilityOptions(dict.fromkeys(actions, Availability.LOCKED_ROUND))
        if room.phase != Phase.DISCUSSION:
            return AbilityOptions(dict.fromkeys(actions, Availability.WRONG_PHASE))
        deadline = tx.phase_clock(room.session_id).phase_deadline
        if deadline is None or at >= deadline:
            return AbilityOptions(dict.fromkeys(actions, Availability.WRONG_PHASE))
        targets = tuple(
            p.player_id
            for p in players
            if p.is_active and p.player_id != actor.player_id
        )
        return AbilityOptions(
            dict.fromkeys(
                actions, Availability.AVAILABLE if targets else Availability.NO_TARGET
            ),
            targets,
        )

    if room.phase != Phase.CHALLENGE:
        return AbilityOptions(dict.fromkeys(actions, Availability.WRONG_PHASE))
    sid = room.session_id
    deadline = tx.get_deadline(sid, room.round)
    if deadline is None or at >= deadline:
        return AbilityOptions(dict.fromkeys(actions, Availability.CHALLENGE_CLOSED))
    solved = tx.completed_challenges(sid)
    open_challenges = [
        c
        for c in tx.round_challenges(room.round, room.challenge_deck)
        if c.challenge_id not in solved
    ]
    if not open_challenges:
        return AbilityOptions(dict.fromkeys(actions, Availability.CHALLENGE_CLOSED))
    if role == Role.CIVILIAN:
        return AbilityOptions(
            dict.fromkeys(actions, Availability.AVAILABLE), deadline=deadline
        )

    hidden_until = tx.clue_hidden_until(sid, room.round)
    clue_hidden = bool(
        hidden_until
        and at < hidden_until
        and any(c.kind == "ESCAPE" for c in open_challenges)
    )
    seconds = tx.sabotaged_seconds(sid, room.round)
    return AbilityOptions(
        {
            AbilityAction.RECOVER_CLUE: Availability.AVAILABLE
            if clue_hidden
            else Availability.NO_SABOTAGE,
            AbilityAction.RESTORE_TIME: Availability.AVAILABLE
            if seconds
            else Availability.NO_SABOTAGE,
        },
        deadline=deadline,
        restorable_seconds=seconds,
    )


def apply_ability(
    tx: "PostgresGameTransaction",
    room: Room,
    player_id: str,
    expected_round: int,
    action: AbilityAction,
    request_id: str,
    target_id: str | None,
    at: datetime,
) -> AbilityUse:
    """Shared action path for humans and bots. Writes and the receipt commit together."""
    sid = room.session_id
    role = tx.get_player_role(sid, player_id)
    if action not in ROLE_ACTIONS.get(role, ()):
        raise SessionError(403, "ABILITY_ROLE", "Your role cannot use this ability.")
    players = tx.game_players(sid)
    actor = next(p for p in players if p.player_id == player_id)
    last_use = tx.ability_use(sid, player_id)
    if (
        actor.is_active
        and room.phase != Phase.GAME_OVER
        and last_use
        and last_use.request_id == request_id
    ):
        if (action, expected_round, target_id) != (
            last_use.action,
            last_use.round,
            last_use.target_id,
        ):
            raise SessionError(
                409,
                "ABILITY_REQUEST_CONFLICT",
                "That request ID was already used for another action.",
            )
        return last_use
    if expected_round != room.round:
        raise SessionError(
            409,
            "STALE_STATE",
            "The game has moved on. Refresh to see the current round.",
        )
    eligible = options(tx, room, actor, role, last_use, at, players)
    reason = eligible.actions[action]
    if reason != Availability.AVAILABLE:
        raise SessionError(*ERRORS[reason])

    if action == AbilityAction.INVESTIGATE:
        if target_id not in eligible.targets:
            raise SessionError(*ERRORS[Availability.NO_TARGET])
        target = next(p for p in players if p.player_id == target_id)
        result = AbilityUse(
            action,
            room.round,
            request_id,
            target_id,
            target.display_name,
            tx.get_player_role(sid, target_id) == Role.MAFIA,
        )
    else:
        seconds = {
            AbilityAction.RESTORE_TIME: eligible.restorable_seconds,
            AbilityAction.EXTEND_TIME: EMERGENCY_SECONDS,
        }.get(action)
        result = AbilityUse(action, room.round, request_id, seconds_added=seconds)
        if seconds is not None:
            tx.set_deadline(
                sid, room.round, eligible.deadline + timedelta(seconds=seconds)
            )
    tx.record_ability(sid, player_id, result, at)
    # The caller's result is returned privately. Shared versions must not signal an investigation.
    if action != AbilityAction.INVESTIGATE:
        tx.add_system_chat(
            sid,
            {
                AbilityAction.RECOVER_CLUE: "System recovery complete. The hidden clue has been restored.",
                AbilityAction.RESTORE_TIME: "The sabotaged challenge timer has been restored.",
                AbilityAction.EXTEND_TIME: "Emergency support activated. Challenge time increased by 15 seconds.",
            }[action],
        )
        tx.bump_version(sid)
    return result
