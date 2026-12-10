-- Challenge decks: a room plays one deck of ten challenges (two per round).
-- Additive: every existing challenge and room becomes part of the STANDARD deck.
CREATE TABLE challenge_decks (
    id text PRIMARY KEY CHECK (id ~ '^[A-Z][A-Z_]{1,31}$')
);
INSERT INTO challenge_decks (id) VALUES ('STANDARD');

ALTER TABLE challenges
    ADD COLUMN deck text NOT NULL DEFAULT 'STANDARD' REFERENCES challenge_decks(id),
    DROP CONSTRAINT challenges_round_kind_key,
    ADD CONSTRAINT challenges_deck_round_kind_key UNIQUE (deck, round, kind);

ALTER TABLE sessions
    ADD COLUMN challenge_deck text NOT NULL DEFAULT 'STANDARD' REFERENCES challenge_decks(id);
