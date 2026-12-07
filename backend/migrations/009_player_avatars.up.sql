ALTER TABLE players ADD COLUMN avatar_id text NOT NULL DEFAULT 'orbit'
    CHECK (avatar_id IN ('orbit', 'circuit', 'pulse', 'signal', 'beacon', 'wave'));
