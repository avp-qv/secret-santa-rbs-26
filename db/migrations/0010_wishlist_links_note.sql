-- 0010: optional shop links (up to 3, e.g. the same shoes on Nike and Puma)
-- and an optional note on each wishlist item. The app only stores http(s) URLs.

ALTER TABLE santa.wishlist_items
  ADD COLUMN links text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(links) <= 3 AND array_position(links, NULL) IS NULL),
  ADD COLUMN note text
    CHECK (note IS NULL OR char_length(btrim(note)) BETWEEN 1 AND 500);
