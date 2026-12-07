ALTER TABLE sabotage_actions ADD COLUMN time_removed_seconds integer
    CHECK (time_removed_seconds IS NULL OR (action = 'REDUCE_TIME' AND time_removed_seconds BETWEEN 0 AND 30));

CREATE TABLE role_ability_uses (
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    actor_id uuid NOT NULL,
    request_id uuid NOT NULL,
    round integer NOT NULL CHECK (round BETWEEN 1 AND 5),
    action text NOT NULL CHECK (action IN ('INVESTIGATE', 'RECOVER_CLUE', 'RESTORE_TIME', 'EXTEND_TIME')),
    target_id uuid,
    target_is_mafia boolean,
    seconds_added integer,
    used_at timestamptz NOT NULL,
    PRIMARY KEY (session_id, actor_id),
    FOREIGN KEY (actor_id, session_id) REFERENCES players(id, session_id),
    FOREIGN KEY (target_id, session_id) REFERENCES players(id, session_id),
    CHECK (target_id IS NULL OR target_id <> actor_id),
    CHECK ((action = 'INVESTIGATE') = (target_id IS NOT NULL)),
    CHECK ((action = 'INVESTIGATE') = (target_is_mafia IS NOT NULL)),
    CHECK (action <> 'INVESTIGATE' OR round >= 3),
    CHECK ((action IN ('RESTORE_TIME', 'EXTEND_TIME')) = (seconds_added IS NOT NULL)),
    CHECK (action <> 'RESTORE_TIME' OR seconds_added BETWEEN 1 AND 30),
    CHECK (action <> 'EXTEND_TIME' OR seconds_added = 15)
);

CREATE UNIQUE INDEX one_sabotage_recovery_per_round
    ON role_ability_uses (session_id, round)
    WHERE action IN ('RECOVER_CLUE', 'RESTORE_TIME');
