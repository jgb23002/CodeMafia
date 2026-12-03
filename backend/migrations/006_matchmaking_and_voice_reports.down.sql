DROP TABLE voice_reports, matchmaking_requests;
DROP INDEX sessions_public_waiting_idx;
ALTER TABLE players DROP COLUMN waiting_seen_at, DROP COLUMN ready;
ALTER TABLE sessions DROP CONSTRAINT matchmaking_countdown_scope,
    DROP COLUMN matchmaking_starts_at, DROP COLUMN mode;
