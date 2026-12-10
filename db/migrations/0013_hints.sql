-- 0013: the Hint Board. Santas post clues about themselves for their own Child,
-- and everyone can read every hint.
--
-- The recipient is shown on the board, so it is stored as a user id. The sender
-- is never stored: sender_tag is an HMAC of the sender's id under the app key,
-- domain-separated ("hint") and per generation, so it can't be matched against
-- assignment tags, other generations or a user id without the key. It only lets
-- the server find the caller's own hints (limits, duplicates, deleting).
--
-- A reset ends the generation, and the app deletes its hints with it.
--
-- Comments under a hint (chat and guesses) are signed: they name their author,
-- like any other post between teammates. Nothing links a comment to the hint's
-- Santa. A guess is a comment that @mentions who the author suspects; the app
-- never says whether a guess is right.

CREATE TABLE santa.hints (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_id  uuid NOT NULL REFERENCES santa.generations (id) ON DELETE CASCADE,
  recipient_id   uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  sender_tag     bytea NOT NULL CHECK (octet_length(sender_tag) = 32),
  body           text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 250),
  hidden_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  -- The same Santa can't post the same text twice (double clicks, retries).
  UNIQUE (generation_id, sender_tag, body)
);
CREATE INDEX hints_board_idx ON santa.hints (generation_id, created_at DESC);

CREATE TABLE santa.hint_comments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hint_id     uuid NOT NULL REFERENCES santa.hints (id) ON DELETE CASCADE,
  author_id   uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  is_guess    boolean NOT NULL DEFAULT false,
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 300),
  hidden_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hint_comments_hint_idx ON santa.hint_comments (hint_id, created_at);

-- Same lock-down as every other table (see 0002_security).
REVOKE ALL ON santa.hints, santa.hint_comments FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON santa.hints, santa.hint_comments TO santa_app;
ALTER TABLE santa.hints ENABLE ROW LEVEL SECURITY;
ALTER TABLE santa.hint_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_access ON santa.hints TO santa_app USING (true) WITH CHECK (true);
CREATE POLICY app_access ON santa.hint_comments TO santa_app USING (true) WITH CHECK (true);
