"""Administrative retention for completed matches."""

from backend.app.database import Database

_ELIGIBLE = """
    status = 'finished' AND phase = 'GAME_OVER'
    AND completed_at < now() - make_interval(days => %s)
    AND EXISTS (SELECT 1 FROM results WHERE results.session_id = sessions.id)
"""


def cleanup_completed(
    database: Database, older_than_days: int, *, apply: bool = False
) -> int:
    if not 1 <= older_than_days <= 36500:
        raise ValueError("Retention must be between 1 and 36500 days.")
    with database.connect() as connection:
        if apply:
            return connection.execute(
                f"DELETE FROM sessions WHERE {_ELIGIBLE}", (older_than_days,)
            ).rowcount
        row = connection.execute(
            f"SELECT count(*) AS count FROM sessions WHERE {_ELIGIBLE}",
            (older_than_days,),
        ).fetchone()
        return row["count"]
