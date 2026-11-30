-- 0007_activities_and_wishes
--
-- 1. Team activity voting: a second poll that works exactly like dinner voting
--    (admin-managed options, one changeable vote per member, counts only).
-- 2. Wishlist items lose their price: the admins set one budget for everyone.

-- ---------------------------------------------------------------- activity voting

CREATE TABLE santa.activity_options (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label        text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  description  text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  sort_order   integer NOT NULL DEFAULT 0,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- One vote per person (primary key), changeable until voting closes.
CREATE TABLE santa.activity_votes (
  user_id     uuid PRIMARY KEY REFERENCES santa.users (id) ON DELETE CASCADE,
  option_id   uuid NOT NULL REFERENCES santa.activity_options (id) ON DELETE CASCADE,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE santa.event_settings
  ADD COLUMN activity_voting_status santa.voting_status NOT NULL DEFAULT 'not_started',
  ADD COLUMN activity_voting_closes_at timestamptz,
  ADD COLUMN activity_results_visibility santa.vote_results_visibility NOT NULL DEFAULT 'after_close';

-- Same lock-down as every other table (see 0002_security).
REVOKE ALL ON santa.activity_options, santa.activity_votes FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON santa.activity_options, santa.activity_votes TO santa_app;
ALTER TABLE santa.activity_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE santa.activity_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_access ON santa.activity_options TO santa_app USING (true) WITH CHECK (true);
CREATE POLICY app_access ON santa.activity_votes TO santa_app USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------- wishlists

ALTER TABLE santa.wishlist_items DROP COLUMN approx_price_inr;
