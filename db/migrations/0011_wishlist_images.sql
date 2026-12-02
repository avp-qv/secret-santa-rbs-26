-- 0011: an optional picture on each wishlist item. The bytes live in the Neon
-- Object Storage bucket "uploads" (private); the row keeps only the object key
-- and its type. Keys are random (wishes/<uuid>.<ext>), so they say nothing
-- about whose wish it is.

ALTER TABLE santa.wishlist_items
  ADD COLUMN image_key text UNIQUE
    CHECK (image_key ~ '^wishes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'),
  ADD COLUMN image_type text
    CHECK (image_type IN ('image/webp', 'image/jpeg')),
  ADD CONSTRAINT wishlist_items_image_pair CHECK ((image_key IS NULL) = (image_type IS NULL));
