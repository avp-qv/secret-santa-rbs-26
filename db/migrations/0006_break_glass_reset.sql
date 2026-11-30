-- 0006_break_glass_reset: a reset request has no target person; pairing
-- requests (santa/child) always have one.
ALTER TABLE santa.break_glass_requests ALTER COLUMN target_user_id DROP NOT NULL;
ALTER TABLE santa.break_glass_requests
  ADD CONSTRAINT break_glass_target_matches_scope CHECK ((scope = 'reset') = (target_user_id IS NULL));
