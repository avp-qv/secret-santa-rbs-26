-- 0003_announcement: a short admin announcement shown at the top of every page
-- (also used for group-wide reminders, e.g. after a reported message).
ALTER TABLE santa.event_settings
  ADD COLUMN announcement text NOT NULL DEFAULT '' CHECK (char_length(announcement) <= 1000);
