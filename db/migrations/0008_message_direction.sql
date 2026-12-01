-- 0008: Santa -> Child replies.
--
-- A message still points at an assignment row and names no one. from_santa only
-- says which side of that row wrote it: false = the row's Child (to their Santa),
-- true = the row's Santa (to their Child). Existing messages are all Child -> Santa.

ALTER TABLE santa.messages ADD COLUMN from_santa boolean NOT NULL DEFAULT false;
