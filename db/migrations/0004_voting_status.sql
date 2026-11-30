-- 0004_voting_status: dinner voting has three stages, which a boolean can't express.
-- "open" voting also closes by itself once voting_closes_at has passed.
CREATE TYPE santa.voting_status AS ENUM ('not_started', 'open', 'closed');

ALTER TABLE santa.event_settings
  ADD COLUMN voting_status santa.voting_status NOT NULL DEFAULT 'not_started';
UPDATE santa.event_settings SET voting_status = 'open' WHERE voting_open;
ALTER TABLE santa.event_settings DROP COLUMN voting_open;
