DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM sessions WHERE challenge_deck <> 'STANDARD') THEN
        RAISE EXCEPTION 'Schema 011 cannot retain rooms that played another challenge deck. Use a compatible release or restore a backup.';
    END IF;
END $$;

-- Unplayed extra decks are seed data and can be seeded again after an upgrade.
DELETE FROM challenges WHERE deck <> 'STANDARD';

ALTER TABLE sessions DROP COLUMN challenge_deck;
ALTER TABLE challenges
    DROP CONSTRAINT challenges_deck_round_kind_key,
    DROP COLUMN deck,
    ADD CONSTRAINT challenges_round_kind_key UNIQUE (round, kind);
DROP TABLE challenge_decks;
