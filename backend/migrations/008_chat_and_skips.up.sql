-- Room chat, per-round "ready to vote" confirmations, and explicit abstentions.
CREATE TABLE chat_messages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    player_id uuid NOT NULL,
    -- Chosen by the browser, so retrying a send never posts the message twice.
    client_id uuid NOT NULL,
    body text NOT NULL CHECK (length(body) BETWEEN 1 AND 300),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chat_messages_client_key UNIQUE (session_id, player_id, client_id),
    FOREIGN KEY (player_id, session_id) REFERENCES players(id, session_id)
);
CREATE INDEX chat_messages_session_idx ON chat_messages (session_id, id);

CREATE TABLE discussion_ready (
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    round integer NOT NULL CHECK (round BETWEEN 1 AND 5),
    player_id uuid NOT NULL,
    PRIMARY KEY (session_id, round, player_id),
    FOREIGN KEY (player_id, session_id) REFERENCES players(id, session_id)
);

-- A vote without a target is an abstention. Existing votes are unchanged.
ALTER TABLE votes ALTER COLUMN target_id DROP NOT NULL;
