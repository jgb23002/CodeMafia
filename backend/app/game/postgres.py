"""PostgreSQL adapter for the round engine, layered on the challenge adapter.

Every writer requires the session's exclusive row lock taken by ``get_room``.
"""

from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime

import psycopg

from backend.app.challenges.postgres import PostgresChallengeTransaction
from backend.app.database import Database
from backend.app.matches import Winner, WinReason
from backend.app.sabotage import SabotageAction
from backend.app.sessions.repository import (
    DEFAULT_AVATAR,
    AvatarId,
    Phase,
    RepositoryError,
    StateConflict,
)

from .chat import HISTORY_PAGE, ChatRecord
from .role_abilities import AbilityAction, AbilityUse


def _utc(value: datetime | None) -> datetime | None:
    return value.astimezone(UTC) if value is not None else None


@dataclass(frozen=True)
class PhaseClock:
    state_version: int
    phase_started_at: datetime | None
    phase_deadline: datetime | None


@dataclass(frozen=True)
class GamePlayerRecord:
    player_id: str
    display_name: str
    is_active: bool
    last_seen_at: datetime | None
    is_bot: bool = False
    avatar_id: AvatarId = DEFAULT_AVATAR


@dataclass(frozen=True)
class RoundOutcomeRecord:
    round: int
    votes_cast: int
    eliminated_player_id: str | None


@dataclass(frozen=True)
class SolveRecord:
    challenge_id: str
    player_id: str


class PostgresGameRepository:
    def __init__(self, database: Database):
        self.database = database

    @contextmanager
    def transaction(self):
        try:
            with self.database.connect() as connection:
                yield PostgresGameTransaction(connection)
        except psycopg.errors.UniqueViolation as error:
            if error.diag.constraint_name in {
                "votes_pkey",
                "sabotage_actions_pkey",
                "round_outcomes_pkey",
                "challenge_completions_pkey",
                "results_pkey",
            }:
                raise StateConflict() from None
            raise RepositoryError() from None
        except psycopg.Error:
            raise RepositoryError() from None


class PostgresGameTransaction(PostgresChallengeTransaction):
    # ---- phase clock ----------------------------------------------------

    def phase_clock(self, session_id: str) -> PhaseClock:
        row = self.connection.execute(
            """SELECT state_version, phase_started_at, phase_deadline
               FROM sessions WHERE id = %s""",
            (session_id,),
        ).fetchone()
        if row is None:
            raise RepositoryError()
        return PhaseClock(
            row["state_version"],
            _utc(row["phase_started_at"]),
            _utc(row["phase_deadline"]),
        )

    def set_phase(
        self,
        session_id: str,
        *,
        from_phase: Phase,
        from_round: int,
        phase: Phase,
        round_number: int,
        started_at: datetime,
        deadline: datetime | None,
    ) -> None:
        """Compare-and-set transition; a concurrent writer makes this a conflict."""
        self._require_exclusive(session_id)
        updated = self.connection.execute(
            """UPDATE sessions
               SET phase = %s, round = %s, phase_started_at = %s, phase_deadline = %s,
                   state_version = state_version + 1
               WHERE id = %s AND phase = %s AND round = %s AND status = 'active'
               RETURNING id""",
            (
                phase.value,
                round_number,
                started_at,
                deadline,
                session_id,
                from_phase.value,
                from_round,
            ),
        ).fetchone()
        if updated is None:
            raise StateConflict()

    def finish(
        self,
        session_id: str,
        *,
        winner: Winner,
        reason: WinReason,
        solved_count: int,
        rounds_played: int,
        at: datetime,
    ) -> None:
        """Store the result and move the room to terminal GAME_OVER atomically."""
        self._require_exclusive(session_id)
        updated = self.connection.execute(
            """UPDATE sessions
               SET phase = 'GAME_OVER', status = 'finished', completed_at = %s,
                   phase_started_at = %s, phase_deadline = NULL,
                   state_version = state_version + 1
               WHERE id = %s AND status = 'active' AND round = %s
               RETURNING id""",
            (at, at, session_id, rounds_played),
        ).fetchone()
        if updated is None:
            raise StateConflict()
        self.connection.execute(
            """INSERT INTO results
               (session_id, winner, reason, solved_count, rounds_played, completed_at)
               VALUES (%s, %s, %s, %s, %s, %s)""",
            (
                session_id,
                winner.value,
                reason.value,
                solved_count,
                rounds_played,
                at,
            ),
        )

    def get_result(self, session_id: str) -> tuple[Winner, WinReason] | None:
        row = self.connection.execute(
            "SELECT winner, reason FROM results WHERE session_id = %s", (session_id,)
        ).fetchone()
        return (Winner(row["winner"]), WinReason(row["reason"])) if row else None

    # ---- players --------------------------------------------------------

    def game_players(self, session_id: str) -> list[GamePlayerRecord]:
        rows = self.connection.execute(
            """SELECT id, display_name, is_active, last_seen_at, is_bot, avatar_id FROM players
               WHERE session_id = %s ORDER BY created_at, id""",
            (session_id,),
        )
        return [
            GamePlayerRecord(
                str(row["id"]),
                row["display_name"],
                row["is_active"],
                _utc(row["last_seen_at"]),
                row["is_bot"],
                row["avatar_id"],
            )
            for row in rows
        ]

    def touch_player(self, player_id: str, at: datetime) -> None:
        """Presence heartbeat, throttled so polls do not rewrite the row constantly."""
        self.connection.execute(
            """UPDATE players SET last_seen_at = %s
               WHERE id = %s AND (last_seen_at IS NULL
                                  OR last_seen_at < %s - interval '2 seconds')""",
            (at, player_id, at),
        )

    def eliminate(self, session_id: str, player_id: str, round_number: int) -> None:
        self._require_exclusive(session_id)
        updated = self.connection.execute(
            """UPDATE players SET is_active = false, eliminated_round = %s
               WHERE id = %s AND session_id = %s AND is_active
               RETURNING id""",
            (round_number, player_id, session_id),
        ).fetchone()
        if updated is None:
            raise StateConflict()

    # ---- votes ----------------------------------------------------------

    def round_votes(self, session_id: str, round_number: int) -> dict[str, str | None]:
        """Voter to target. A target of None is an explicit abstention."""
        rows = self.connection.execute(
            """SELECT voter_id, target_id FROM votes
               WHERE session_id = %s AND round = %s""",
            (session_id, round_number),
        )
        return {
            str(row["voter_id"]): str(row["target_id"]) if row["target_id"] else None
            for row in rows
        }

    def record_vote(
        self, session_id: str, round_number: int, voter_id: str, target_id: str | None
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """INSERT INTO votes (session_id, round, voter_id, target_id)
               VALUES (%s, %s, %s, %s)""",
            (session_id, round_number, voter_id, target_id),
        )

    def record_round_outcome(
        self,
        session_id: str,
        round_number: int,
        votes_cast: int,
        eliminated_player_id: str | None,
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """INSERT INTO round_outcomes
               (session_id, round, votes_cast, eliminated_player_id)
               VALUES (%s, %s, %s, %s)""",
            (session_id, round_number, votes_cast, eliminated_player_id),
        )

    def latest_round_outcome(self, session_id: str) -> RoundOutcomeRecord | None:
        row = self.connection.execute(
            """SELECT round, votes_cast, eliminated_player_id FROM round_outcomes
               WHERE session_id = %s ORDER BY round DESC LIMIT 1""",
            (session_id,),
        ).fetchone()
        if row is None:
            return None
        eliminated = row["eliminated_player_id"]
        return RoundOutcomeRecord(
            row["round"], row["votes_cast"], str(eliminated) if eliminated else None
        )

    # ---- discussion ------------------------------------------------------

    def ready_players(self, session_id: str, round_number: int) -> set[str]:
        rows = self.connection.execute(
            "SELECT player_id FROM discussion_ready WHERE session_id = %s AND round = %s",
            (session_id, round_number),
        )
        return {str(row["player_id"]) for row in rows}

    def set_ready(
        self, session_id: str, round_number: int, player_id: str, ready: bool
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """INSERT INTO discussion_ready (session_id, round, player_id)
               VALUES (%s, %s, %s) ON CONFLICT DO NOTHING"""
            if ready
            else """DELETE FROM discussion_ready
                    WHERE session_id = %s AND round = %s AND player_id = %s""",
            (session_id, round_number, player_id),
        )

    # ---- solves ----------------------------------------------------------

    def solves(self, session_id: str) -> list[SolveRecord]:
        """First correct solver of each challenge. The primary key allows one per match."""
        rows = self.connection.execute(
            """SELECT challenge_id, completed_by FROM challenge_completions
               WHERE session_id = %s ORDER BY completed_at, challenge_id""",
            (session_id,),
        )
        return [
            SolveRecord(row["challenge_id"], str(row["completed_by"])) for row in rows
        ]

    # ---- chat ------------------------------------------------------------
    # Writers hold the room's exclusive lock, so IDs become visible in order and
    # a reader's "after" cursor can never skip a message.

    _CHAT = """SELECT m.id, m.player_id, m.sender_name, m.sender_avatar,
                      m.sender_is_bot, m.body, m.created_at FROM chat_messages m"""

    @staticmethod
    def _message(row) -> ChatRecord:
        return ChatRecord(
            row["id"],
            str(row["player_id"]) if row["player_id"] is not None else None,
            row["sender_name"],
            row["sender_avatar"],
            row["sender_is_bot"],
            row["body"],
            row["created_at"].astimezone(UTC),
        )

    def last_chat_id(self, session_id: str) -> int:
        return self.connection.execute(
            "SELECT coalesce(max(id), 0) AS id FROM chat_messages WHERE session_id = %s",
            (session_id,),
        ).fetchone()["id"]

    def chat_after(self, session_id: str, after: int) -> list[ChatRecord]:
        """The next page after a cursor, or the newest page when there is no cursor."""
        rows = self.connection.execute(
            f"""{self._CHAT} WHERE m.session_id = %s AND m.id > %s
                ORDER BY m.id {"ASC" if after else "DESC"} LIMIT %s""",
            (session_id, after, HISTORY_PAGE),
        ).fetchall()
        return sorted(map(self._message, rows), key=lambda m: m.message_id)

    def find_chat(
        self, session_id: str, player_id: str, client_id: str
    ) -> ChatRecord | None:
        row = self.connection.execute(
            f"""{self._CHAT} WHERE m.session_id = %s AND m.player_id = %s
                AND m.client_id = %s""",
            (session_id, player_id, client_id),
        ).fetchone()
        return self._message(row) if row else None

    def chat_count_since(self, session_id: str, player_id: str, since: datetime) -> int:
        return self.connection.execute(
            """SELECT count(*) AS total FROM chat_messages
               WHERE session_id = %s AND player_id = %s AND created_at > %s""",
            (session_id, player_id, since),
        ).fetchone()["total"]

    def add_chat(
        self, session_id: str, player_id: str, client_id: str, text: str, at: datetime
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """INSERT INTO chat_messages (session_id, player_id, client_id, body,
                                           created_at, sender_name, sender_avatar, sender_is_bot)
               SELECT session_id, id, %s, %s, %s, display_name, avatar_id, is_bot
               FROM players WHERE session_id = %s AND id = %s
               ON CONFLICT (session_id, player_id, client_id) DO NOTHING""",
            (client_id, text, at, session_id, player_id),
        )

    # ---- sabotage -------------------------------------------------------

    def sabotage_history(self, session_id: str) -> dict[int, SabotageAction]:
        rows = self.connection.execute(
            "SELECT round, action FROM sabotage_actions WHERE session_id = %s",
            (session_id,),
        )
        return {row["round"]: SabotageAction(row["action"]) for row in rows}

    def record_sabotage(
        self,
        session_id: str,
        round_number: int,
        action: SabotageAction,
        actor_id: str,
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """INSERT INTO sabotage_actions (session_id, round, action, actor_id)
               VALUES (%s, %s, %s, %s)""",
            (session_id, round_number, action.value, actor_id),
        )

    def record_sabotaged_seconds(
        self, session_id: str, round_number: int, seconds: int
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """UPDATE sabotage_actions SET time_removed_seconds = %s
               WHERE session_id = %s AND round = %s AND action = 'REDUCE_TIME'""",
            (seconds, session_id, round_number),
        )

    def sabotaged_seconds(self, session_id: str, round_number: int) -> int:
        row = self.connection.execute(
            """SELECT a.time_removed_seconds FROM sabotage_actions a
               WHERE a.session_id = %s AND a.round = %s AND a.action = 'REDUCE_TIME'
                 AND NOT EXISTS (
                     SELECT 1 FROM role_ability_uses u
                     WHERE u.session_id = a.session_id AND u.round = a.round AND u.action = 'RESTORE_TIME'
                 )""",
            (session_id, round_number),
        ).fetchone()
        return (row["time_removed_seconds"] or 0) if row else 0

    def time_was_restored(self, session_id: str, round_number: int) -> bool:
        return (
            self.connection.execute(
                "SELECT 1 FROM role_ability_uses WHERE session_id = %s AND round = %s AND action = 'RESTORE_TIME'",
                (session_id, round_number),
            ).fetchone()
            is not None
        )

    def ability_use(self, session_id: str, player_id: str) -> AbilityUse | None:
        row = self.connection.execute(
            """SELECT u.action, u.round, u.request_id, u.target_id, u.target_is_mafia,
                      u.seconds_added, p.display_name AS target_name
               FROM role_ability_uses u LEFT JOIN players p ON p.id = u.target_id AND p.session_id = u.session_id
               WHERE u.session_id = %s AND u.actor_id = %s""",
            (session_id, player_id),
        ).fetchone()
        if row is None:
            return None
        return AbilityUse(
            AbilityAction(row["action"]),
            row["round"],
            str(row["request_id"]),
            str(row["target_id"]) if row["target_id"] else None,
            row["target_name"],
            row["target_is_mafia"],
            row["seconds_added"],
        )

    def record_ability(
        self, session_id: str, actor_id: str, use: AbilityUse, at: datetime
    ) -> None:
        self._require_exclusive(session_id)
        self.connection.execute(
            """INSERT INTO role_ability_uses
                   (session_id, actor_id, request_id, round, action, target_id, target_is_mafia, seconds_added, used_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                session_id,
                actor_id,
                use.request_id,
                use.round,
                use.action,
                use.target_id,
                use.target_is_mafia,
                use.seconds_added,
                at,
            ),
        )

    def public_ability_events(self, session_id: str) -> list[tuple[int, str]]:
        # The query itself excludes investigations and does not read actor or target information.
        rows = self.connection.execute(
            """SELECT round, action FROM role_ability_uses
               WHERE session_id = %s AND action IN ('RECOVER_CLUE', 'RESTORE_TIME', 'EXTEND_TIME')
               ORDER BY used_at, round, action""",
            (session_id,),
        )
        return [(row["round"], row["action"]) for row in rows]
