DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM chat_messages m LEFT JOIN players p ON p.id = m.player_id AND p.session_id = m.session_id
        WHERE p.id IS NULL
    ) OR EXISTS (
        SELECT 1 FROM voice_reports r
        LEFT JOIN players source ON source.id = r.reporter_id AND source.session_id = r.session_id
        LEFT JOIN players target ON target.id = r.reported_id AND target.session_id = r.session_id
        WHERE r.channel = 'TEXT' OR source.id IS NULL OR target.id IS NULL
    ) THEN
        RAISE EXCEPTION 'Schema 010 cannot retain the existing room communications. Use a compatible release or restore a backup.';
    END IF;
END $$;

ALTER TABLE voice_reports
    DROP COLUMN channel,
    DROP COLUMN reporter_name,
    DROP COLUMN reported_name,
    ADD FOREIGN KEY (reporter_id, session_id) REFERENCES players(id, session_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (reported_id, session_id) REFERENCES players(id, session_id) ON DELETE CASCADE;

ALTER TABLE chat_messages
    DROP CONSTRAINT chat_message_sender,
    DROP COLUMN sender_name,
    DROP COLUMN sender_avatar,
    DROP COLUMN sender_is_bot,
    ALTER COLUMN player_id SET NOT NULL,
    ADD FOREIGN KEY (player_id, session_id) REFERENCES players(id, session_id);
