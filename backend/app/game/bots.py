"""Rule-based browser-independent turns, replayable from a room's persisted clock."""

from dataclasses import replace
from datetime import datetime, timedelta
from random import Random
from typing import TYPE_CHECKING
from uuid import uuid4

from backend.app.challenges.service import MAX_ANSWER_LENGTH
from backend.app.sabotage import MAX_SABOTAGES, SabotageAction
from backend.app.sessions.repository import Phase, Role, Room

from .postgres import GamePlayerRecord, PhaseClock, PostgresGameTransaction
from .role_abilities import AbilityAction, Availability, apply_ability, options
from .rules import FIRST_ELIMINATION_ROUND, challenge_window

if TYPE_CHECKING:
    from .service import GameService


def play_bot_turns(
    engine: "GameService",
    tx: PostgresGameTransaction,
    room: Room,
    clock: PhaseClock,
    now: datetime,
) -> tuple[Room, datetime | None]:
    """Use stable per-turn decisions and existing action records as the idempotency ledger."""
    if room.phase not in (
        Phase.SABOTAGE,
        Phase.CHALLENGE,
        Phase.DISCUSSION,
        Phase.VOTING,
    ):
        return room, None
    players = [
        player for player in tx.game_players(room.session_id) if player.is_active
    ]
    bots = [player for player in players if player.is_bot]
    if not bots or clock.phase_started_at is None or clock.phase_deadline is None:
        return room, None
    started, end = clock.phase_started_at, clock.phase_deadline
    turns = []
    for bot in bots:
        role = tx.get_player_role(room.session_id, bot.player_id)
        rng = Random(
            f"{room.session_id}:{room.round}:{room.phase.value}:{bot.player_id}"
        )
        if room.phase != Phase.DISCUSSION:
            due = started + (end - started) * rng.uniform(0.28, 0.68)
            turns.append((due, bot.player_id, False, bot, role, rng))
        ability_fraction = (
            {Role.HACKER: 0.16, Role.CIVILIAN: 0.80}.get(role)
            if room.phase == Phase.CHALLENGE
            else 0.42
            if room.phase == Phase.DISCUSSION and role == Role.DETECTIVE
            else None
        )
        if (
            ability_fraction is not None
            and tx.ability_use(room.session_id, bot.player_id) is None
        ):
            ability_rng = Random(
                f"{room.session_id}:{room.round}:{bot.player_id}:ability"
            )
            delay = (end - started) * (
                ability_fraction + ability_rng.uniform(-0.04, 0.04)
            )
            if role == Role.HACKER:
                delay = min(delay, timedelta(seconds=20))
            turns.append((started + delay, bot.player_id, True, bot, role, ability_rng))
    last_action = None
    for due, _, is_ability, bot, role, rng in sorted(turns):
        if due > now:
            break
        deadline = engine._effective_deadline(tx, room, end)
        if deadline is None or due >= deadline:
            continue
        if is_ability:
            if now < deadline:
                _support(tx, room, bot, role, rng, due, now, players)
        elif room.phase == Phase.SABOTAGE:
            history = tx.sabotage_history(room.session_id)
            if (
                len(history) < MAX_SABOTAGES
                and room.round not in history
                and role == Role.MAFIA
                and rng.random() < 0.75
            ):
                base = engine.timings.challenge
                can_cut_time = challenge_window(base, True) < base
                prefers_time = rng.random() < (
                    0.35 if room.round < FIRST_ELIMINATION_ROUND else 0.65
                )
                action = (
                    SabotageAction.REDUCE_TIME
                    if can_cut_time and prefers_time
                    else SabotageAction.HIDE_CLUE
                )
                engine.record_sabotage(tx, room, bot.player_id, action)
                last_action = due
        elif room.phase == Phase.VOTING:
            if bot.player_id not in tx.round_votes(room.session_id, room.round):
                candidates = [
                    p.player_id for p in players if p.player_id != bot.player_id
                ]
                if candidates:
                    intel = (
                        tx.ability_use(room.session_id, bot.player_id)
                        if role == Role.DETECTIVE
                        else None
                    )
                    known_mafia = (
                        intel.target_id if intel and intel.target_is_mafia else None
                    )
                    choice = (
                        known_mafia
                        if known_mafia in candidates
                        else rng.choice(candidates)
                    )
                    engine.record_vote(tx, room, bot.player_id, choice)
                    last_action = due
        else:
            action_at, won = _attempt(engine, tx, room, bot, rng, due)
            if won:
                return replace(room, phase=Phase.GAME_OVER), action_at
            if action_at is not None:
                last_action = max(last_action or action_at, action_at)
    return room, last_action


def _support(tx, room, bot, role, rng, due, now, players) -> None:
    if role == Role.CIVILIAN:
        deadline = tx.get_deadline(room.session_id, room.round)
        if deadline is None:
            return
        due = max(due, deadline - timedelta(seconds=rng.randint(18, 26)))
        if due > now:
            return
    elif rng.random() > 0.8:
        return
    last_use = tx.ability_use(room.session_id, bot.player_id)
    state = options(tx, room, bot, role, last_use, now, players)
    for action, availability in state.actions.items():
        if availability == Availability.AVAILABLE:
            target = (
                rng.choice(state.targets)
                if action == AbilityAction.INVESTIGATE
                else None
            )
            apply_ability(
                tx, room, bot.player_id, room.round, action, str(uuid4()), target, now
            )
            return


def _attempt(
    engine: "GameService",
    tx: PostgresGameTransaction,
    room: Room,
    bot: GamePlayerRecord,
    rng: Random,
    due: datetime,
) -> tuple[datetime | None, bool]:
    sid = room.session_id
    challenges = tx.round_challenges(room.round, room.challenge_deck)
    attempted = tx.attempt_counts(sid, bot.player_id)
    if any(attempted.get(challenge.challenge_id, 0) for challenge in challenges):
        return None, False
    solved = tx.completed_challenges(sid)
    hidden_until = tx.clue_hidden_until(sid, room.round, due)
    available = [
        challenge
        for challenge in challenges
        if challenge.challenge_id not in solved
        and (challenge.kind != "ESCAPE" or hidden_until is None or due >= hidden_until)
    ]
    if not available:
        return None, False
    challenge = rng.choice(available)
    probability = engine.bot_solve_probability
    if tx.get_player_role(sid, bot.player_id) == Role.MAFIA:
        probability *= 0.8
    accepted = next(
        (
            value
            for value in challenge.answer_key["accepted"]
            if len(value) <= MAX_ANSWER_LENGTH
        ),
        None,
    )
    answer = (
        accepted
        if accepted is not None and rng.random() < probability
        else f"Computer guess {rng.getrandbits(64):016x}"
    )
    response = engine.bot_challenges.answer_locked(
        tx,
        room,
        bot.player_id,
        bot.is_active,
        challenge.challenge_id,
        answer,
        room.round,
        at=due,
        bot=True,
    )
    return due, response["phase"] == Phase.GAME_OVER.value
