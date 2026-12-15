-- 0017: an optional picture on a thank-you note (the gift they got). The bytes
-- live in the private "uploads" bucket under a random key, like wish pictures.

ALTER TABLE santa.thanks_notes
  ADD COLUMN image_key  text CHECK (image_key ~ '^thanks/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'),
  ADD COLUMN image_type text CHECK (image_type IN ('image/webp', 'image/jpeg')),
  ADD CONSTRAINT thanks_notes_image_pair CHECK ((image_key IS NULL) = (image_type IS NULL));
CREATE UNIQUE INDEX thanks_notes_image_key_idx ON santa.thanks_notes (image_key) WHERE image_key IS NOT NULL;
