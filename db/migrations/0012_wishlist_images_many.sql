-- 0012: up to three pictures per wish (was one). Each picture is a row here,
-- ordered by position (0, 1, 2); the bytes stay in the private "uploads"
-- bucket under a random key. Existing pictures move over as position 0.
-- The unique (item_id, position) pair and the position range cap it at three.

CREATE TABLE santa.wishlist_images (
  key        text PRIMARY KEY
    CHECK (key ~ '^wishes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'),
  item_id    uuid NOT NULL REFERENCES santa.wishlist_items (id) ON DELETE CASCADE,
  type       text NOT NULL CHECK (type IN ('image/webp', 'image/jpeg')),
  position   smallint NOT NULL CHECK (position BETWEEN 0 AND 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, position)
);

INSERT INTO santa.wishlist_images (key, item_id, type, position)
SELECT image_key, id, image_type, 0 FROM santa.wishlist_items WHERE image_key IS NOT NULL;

ALTER TABLE santa.wishlist_items
  DROP CONSTRAINT wishlist_items_image_pair,
  DROP COLUMN image_key,
  DROP COLUMN image_type;

-- Same lock-down as every other table (see 0002_security).
REVOKE ALL ON santa.wishlist_images FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON santa.wishlist_images TO santa_app;
ALTER TABLE santa.wishlist_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_access ON santa.wishlist_images TO santa_app USING (true) WITH CHECK (true);
