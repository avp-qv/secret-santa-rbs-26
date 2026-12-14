-- 0016: replies to hint comments. One level deep: a reply's parent is always a
-- top-level comment of the same hint (the app flattens replies to replies).
-- Deleting a comment deletes its replies.

ALTER TABLE santa.hint_comments
  ADD COLUMN parent_id uuid REFERENCES santa.hint_comments (id) ON DELETE CASCADE;
CREATE INDEX hint_comments_parent_idx ON santa.hint_comments (parent_id) WHERE parent_id IS NOT NULL;
