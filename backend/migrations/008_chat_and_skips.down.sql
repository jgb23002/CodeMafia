DELETE FROM votes WHERE target_id IS NULL;
ALTER TABLE votes ALTER COLUMN target_id SET NOT NULL;
DROP TABLE discussion_ready, chat_messages;
