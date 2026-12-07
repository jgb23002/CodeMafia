-- Take a snapshot of the sender so lobby chat survives a seat leaving.
ALTER TABLE chat_messages
    ADD COLUMN sender_name text,
    ADD COLUMN sender_avatar text,
    ADD COLUMN sender_is_bot boolean NOT NULL DEFAULT false,
    ALTER COLUMN player_id DROP NOT NULL,
    DROP CONSTRAINT chat_messages_player_id_session_id_fkey;

UPDATE chat_messages m SET sender_name = p.display_name,
    sender_avatar = p.avatar_id, sender_is_bot = p.is_bot
FROM players p WHERE p.id = m.player_id AND p.session_id = m.session_id;

ALTER TABLE chat_messages
    ADD CONSTRAINT chat_message_sender CHECK (
        (player_id IS NULL AND sender_name IS NULL AND sender_avatar IS NULL AND NOT sender_is_bot)
        OR (player_id IS NOT NULL AND sender_name IS NOT NULL AND sender_avatar IS NOT NULL)
    );

-- Reports stay with the room even when a waiting player leaves.
ALTER TABLE voice_reports
    ADD COLUMN channel text NOT NULL DEFAULT 'VOICE' CHECK (channel IN ('TEXT', 'VOICE')),
    ADD COLUMN reporter_name text,
    ADD COLUMN reported_name text,
    DROP CONSTRAINT voice_reports_reporter_id_session_id_fkey,
    DROP CONSTRAINT voice_reports_reported_id_session_id_fkey;

UPDATE voice_reports r SET reporter_name = source.display_name, reported_name = target.display_name
FROM players source, players target
WHERE source.id = r.reporter_id AND target.id = r.reported_id
    AND source.session_id = r.session_id AND target.session_id = r.session_id;
