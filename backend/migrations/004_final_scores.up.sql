CREATE TABLE final_scores (
    session_id uuid NOT NULL REFERENCES results(session_id) ON DELETE CASCADE,
    player_id uuid NOT NULL,
    score integer NOT NULL CHECK (score >= 0),
    PRIMARY KEY (session_id, player_id),
    FOREIGN KEY (player_id, session_id) REFERENCES players(id, session_id)
        DEFERRABLE INITIALLY DEFERRED
);

-- A result can be created by voting, escape, or the internal match repository.
-- Calculate scores in the same transaction for every path, using only persisted data.
CREATE FUNCTION match_scores(match_id uuid, winning_side text)
RETURNS TABLE (player_id uuid, score integer)
LANGUAGE sql STABLE AS $$
    SELECT roles.player_id,
           CASE WHEN (roles.role = 'MAFIA') = (winning_side = 'MAFIA')
                THEN 100 ELSE 0 END + 10 * count(solves.challenge_id)::integer
    FROM role_assignments AS roles
    LEFT JOIN challenge_completions AS solves
      ON solves.session_id = roles.session_id AND solves.completed_by = roles.player_id
    WHERE roles.session_id = match_id
    GROUP BY roles.player_id, roles.role;
$$;

INSERT INTO final_scores (session_id, player_id, score)
SELECT result.session_id, scores.player_id, scores.score
FROM results AS result
CROSS JOIN LATERAL match_scores(result.session_id, result.winner) AS scores;

CREATE FUNCTION save_final_scores() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO final_scores (session_id, player_id, score)
    SELECT NEW.session_id, scores.player_id, scores.score
    FROM match_scores(NEW.session_id, NEW.winner) AS scores;
    RETURN NEW;
END;
$$;

CREATE TRIGGER results_save_final_scores
AFTER INSERT ON results
FOR EACH ROW EXECUTE FUNCTION save_final_scores();
