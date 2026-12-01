-- Round engine: server-owned phase deadlines, a monotonic state version for
-- stale-client protection, eliminations, sabotage actions and round outcomes.
ALTER TABLE sessions
    ADD COLUMN state_version bigint NOT NULL DEFAULT 0 CHECK (state_version >= 0),
    ADD COLUMN phase_started_at timestamptz,
    ADD COLUMN phase_deadline timestamptz,
    ADD CONSTRAINT sessions_phase_window_check
        CHECK (phase_deadline IS NULL OR phase_started_at IS NOT NULL);

ALTER TABLE players
    ADD COLUMN last_seen_at timestamptz,
    ADD COLUMN eliminated_round integer CHECK (eliminated_round BETWEEN 3 AND 5),
    ADD CONSTRAINT players_elimination_check
        CHECK (is_active = (eliminated_round IS NULL));

CREATE TABLE sabotage_actions (
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    round integer NOT NULL CHECK (round BETWEEN 1 AND 5),
    action text NOT NULL CHECK (action IN ('HIDE_CLUE','REDUCE_TIME')),
    actor_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, round),
    FOREIGN KEY (actor_id, session_id) REFERENCES players(id, session_id)
);

CREATE TABLE round_outcomes (
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    round integer NOT NULL CHECK (round BETWEEN 1 AND 5),
    votes_cast integer NOT NULL CHECK (votes_cast BETWEEN 0 AND 4),
    eliminated_player_id uuid,
    resolved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, round),
    CHECK (eliminated_player_id IS NULL OR round >= 3),
    FOREIGN KEY (eliminated_player_id, session_id) REFERENCES players(id, session_id)
);
