-- 0018: up to two pictures per thank-you note (was one). Each picture is a row
-- here, ordered by position (0, 1); the bytes stay in the private "uploads"
-- bucket under a random key. Existing pictures move over as position 0.

CREATE TABLE santa.thanks_images (
  key        text PRIMARY KEY
    CHECK (key ~ '^thanks/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'),
  note_id    uuid NOT NULL REFERENCES santa.thanks_notes (id) ON DELETE CASCADE,
  type       text NOT NULL CHECK (type IN ('image/webp', 'image/jpeg')),
  position   smallint NOT NULL CHECK (position BETWEEN 0 AND 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (note_id, position)
);

INSERT INTO santa.thanks_images (key, note_id, type, position)
SELECT image_key, id, image_type, 0 FROM santa.thanks_notes WHERE image_key IS NOT NULL;

DROP INDEX santa.thanks_notes_image_key_idx;
ALTER TABLE santa.thanks_notes
  DROP CONSTRAINT thanks_notes_image_pair,
  DROP COLUMN image_key,
  DROP COLUMN image_type;

-- Same lock-down as every other table (see 0002_security).
REVOKE ALL ON santa.thanks_images FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON santa.thanks_images TO santa_app;
ALTER TABLE santa.thanks_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_access ON santa.thanks_images TO santa_app USING (true) WITH CHECK (true);
