ALTER TABLE sessions
    ADD COLUMN mode text NOT NULL DEFAULT 'PRIVATE' CHECK (mode IN ('PRIVATE', 'PUBLIC')),
    ADD COLUMN matchmaking_starts_at timestamptz,
    ADD CONSTRAINT matchmaking_countdown_scope CHECK (
        matchmaking_starts_at IS NULL OR (mode = 'PUBLIC' AND phase = 'WAITING')
    );

ALTER TABLE players
    ADD COLUMN waiting_seen_at timestamptz,
    ADD COLUMN ready boolean NOT NULL DEFAULT false;

CREATE INDEX sessions_public_waiting_idx ON sessions (created_at, id)
    WHERE mode = 'PUBLIC' AND phase = 'WAITING';

-- Keep a consumed key after cancellation or cleanup, so retrying it never creates a new seat.
CREATE TABLE matchmaking_requests (
    token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    player_id uuid UNIQUE REFERENCES players(id) ON DELETE SET NULL
);

CREATE TABLE voice_reports (
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    reporter_id uuid NOT NULL,
    reported_id uuid NOT NULL,
    category text NOT NULL CHECK (category IN ('HARASSMENT', 'HATE', 'THREATS', 'OTHER')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, reporter_id, reported_id),
    CHECK (reporter_id <> reported_id),
    FOREIGN KEY (reporter_id, session_id) REFERENCES players(id, session_id) ON DELETE CASCADE,
    FOREIGN KEY (reported_id, session_id) REFERENCES players(id, session_id) ON DELETE CASCADE
);
