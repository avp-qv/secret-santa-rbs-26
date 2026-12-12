-- 0015: feedback for the admins and the "Thanks, Santa" wall.
--
-- Feedback goes to the admins only. It can be sent anonymously, in which case
-- no author is stored at all. Thank-you notes are public and name nobody: they
-- are addressed to "Santa" and shown without an author. author_id is kept only
-- so people can delete their own notes; nothing links a note to a Santa.

CREATE TABLE santa.feedback (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id   uuid REFERENCES santa.users (id) ON DELETE SET NULL,
  rating      smallint CHECK (rating BETWEEN 1 AND 5),
  body        text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (rating IS NOT NULL OR char_length(btrim(body)) > 0)
);
CREATE INDEX feedback_created_idx ON santa.feedback (created_at DESC);

CREATE TABLE santa.thanks_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id   uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX thanks_notes_created_idx ON santa.thanks_notes (created_at DESC);

-- Same lock-down as every other table (see 0002_security).
REVOKE ALL ON santa.feedback, santa.thanks_notes FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON santa.feedback, santa.thanks_notes TO santa_app;
ALTER TABLE santa.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE santa.thanks_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_access ON santa.feedback TO santa_app USING (true) WITH CHECK (true);
CREATE POLICY app_access ON santa.thanks_notes TO santa_app USING (true) WITH CHECK (true);
