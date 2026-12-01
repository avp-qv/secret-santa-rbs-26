-- 0009: lets the expired-session sweep at login use an index.

CREATE INDEX sessions_expires_idx ON santa.sessions (expires_at);
