-- 0014: the group chat ("Everyone" tab in Messages).
--
-- Unlike Santa/Child messages these are signed: everyone sees who wrote what,
-- like any team chat. Nothing here touches the draw, so it works in every
-- event state. Authors can delete their own messages; admins can delete any.

CREATE TABLE santa.group_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id   uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  body        text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX group_messages_created_idx ON santa.group_messages (created_at DESC);

-- Same lock-down as every other table (see 0002_security).
REVOKE ALL ON santa.group_messages FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON santa.group_messages TO santa_app;
ALTER TABLE santa.group_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_access ON santa.group_messages TO santa_app USING (true) WITH CHECK (true);
