-- 0001_schema: tables for RBS Secret Santa 2026.
--
-- Privacy rules baked into this schema (see docs/DESIGN.md):
--   * assignments never hold a plaintext user id. santa_tag/child_tag are
--     domain-separated HMACs, santa_ct/child_ct are AES-256-GCM ciphertexts.
--     Both are computed in the app server; the key never enters the database.
--   * messages reference an assignment row, never a santa or child user id,
--     and the body is encrypted.
--   * audit_log never stores a resolved pairing.

CREATE SCHEMA santa;

-- ---------------------------------------------------------------- enums

CREATE TYPE santa.user_role AS ENUM ('participant', 'admin');
CREATE TYPE santa.user_status AS ENUM ('pending', 'active', 'disabled');
CREATE TYPE santa.event_state AS ENUM (
  'registration_open', 'registration_closed', 'generated', 'locked', 'revealed'
);
CREATE TYPE santa.reveal_mode AS ENUM ('own_santa', 'full_list');
CREATE TYPE santa.vote_results_visibility AS ENUM ('hidden', 'after_vote', 'after_close');
CREATE TYPE santa.generation_status AS ENUM ('active', 'reset');
CREATE TYPE santa.report_status AS ENUM ('open', 'dismissed', 'message_hidden');
CREATE TYPE santa.notice_kind AS ENUM ('moderation_warning', 'password_reset');
CREATE TYPE santa.break_glass_scope AS ENUM ('santa', 'child');
CREATE TYPE santa.break_glass_status AS ENUM ('pending', 'approved', 'rejected', 'consumed', 'expired');

-- ---------------------------------------------------------------- helpers

CREATE FUNCTION santa.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------- users & sessions

-- One row per person. Being 'active' means being in the draw (admins included).
CREATE TABLE santa.users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username              text NOT NULL UNIQUE
                        CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  display_name          text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
  password_hash         text NOT NULL,
  must_change_password  boolean NOT NULL DEFAULT false,
  password_reset_at     timestamptz,
  role                  santa.user_role NOT NULL DEFAULT 'participant',
  status                santa.user_status NOT NULL DEFAULT 'pending',
  is_remote             boolean NOT NULL DEFAULT false,
  approved_at           timestamptz,
  approved_by           uuid REFERENCES santa.users (id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER users_touch BEFORE UPDATE ON santa.users
  FOR EACH ROW EXECUTE FUNCTION santa.touch_updated_at();

-- The cookie holds a random token; only its SHA-256 is stored here.
CREATE TABLE santa.sessions (
  token_hash  bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id     uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON santa.sessions (user_id);

-- ---------------------------------------------------------------- event settings (singleton)

CREATE TABLE santa.event_settings (
  id                        smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  state                     santa.event_state NOT NULL DEFAULT 'registration_open',
  signup_requires_approval  boolean NOT NULL DEFAULT true,
  -- All dates are stored as timestamptz and displayed in Asia/Kolkata.
  wishlist_opens_at         timestamptz,
  registration_closes_at    timestamptz,
  generation_at             timestamptz,
  exchange_at               timestamptz,
  dinner_at                 timestamptz,
  reveal_at                 timestamptz,
  budget_inr                integer CHECK (budget_inr IS NULL OR budget_inr BETWEEN 0 AND 1000000),
  rules_md                  text NOT NULL DEFAULT '' CHECK (char_length(rules_md) <= 20000),
  timeline_md               text NOT NULL DEFAULT '' CHECK (char_length(timeline_md) <= 20000),
  wishlist_locked           boolean NOT NULL DEFAULT false,
  voting_open               boolean NOT NULL DEFAULT false,
  voting_closes_at          timestamptz,
  vote_results_visibility   santa.vote_results_visibility NOT NULL DEFAULT 'after_close',
  reveal_mode               santa.reveal_mode NOT NULL DEFAULT 'own_santa',
  exclusions_enabled        boolean NOT NULL DEFAULT false,
  updated_at                timestamptz NOT NULL DEFAULT now(),
  updated_by                uuid REFERENCES santa.users (id) ON DELETE SET NULL
);
CREATE TRIGGER event_settings_touch BEFORE UPDATE ON santa.event_settings
  FOR EACH ROW EXECUTE FUNCTION santa.touch_updated_at();
INSERT INTO santa.event_settings (id) VALUES (1);

-- ---------------------------------------------------------------- wishlists

CREATE TABLE santa.wishlist_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id           uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  text               text NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 200),
  priority           smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  approx_price_inr   integer CHECK (approx_price_inr IS NULL OR approx_price_inr BETWEEN 0 AND 1000000),
  sort_order         integer NOT NULL DEFAULT 0,
  hidden_by_admin_at timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wishlist_items_owner_idx ON santa.wishlist_items (owner_id, sort_order);
CREATE TRIGGER wishlist_items_touch BEFORE UPDATE ON santa.wishlist_items
  FOR EACH ROW EXECUTE FUNCTION santa.touch_updated_at();

-- ---------------------------------------------------------------- assignments

-- Optional "never pair these two" rules (unordered pair).
CREATE TABLE santa.exclusions (
  a_id        uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  b_id        uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (a_id, b_id),
  CHECK (a_id < b_id)
);

CREATE TABLE santa.generations (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status             santa.generation_status NOT NULL DEFAULT 'active',
  participant_count  integer NOT NULL CHECK (participant_count >= 3),
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  locked_at          timestamptz,
  reset_at           timestamptz
);
-- At most one live generation at a time.
CREATE UNIQUE INDEX generations_one_active ON santa.generations (status) WHERE status = 'active';

-- One row per Santa. No column here identifies a person without the app key.
CREATE TABLE santa.assignments (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  generation_id         uuid NOT NULL REFERENCES santa.generations (id) ON DELETE CASCADE,
  santa_tag             bytea NOT NULL CHECK (octet_length(santa_tag) = 32),
  child_tag             bytea NOT NULL CHECK (octet_length(child_tag) = 32),
  santa_ct              bytea NOT NULL,
  child_ct              bytea NOT NULL,
  key_version           smallint NOT NULL CHECK (key_version > 0),
  -- Bumped whenever this Santa's Child changes (drop-out / late join).
  version               integer NOT NULL DEFAULT 1 CHECK (version > 0),
  spun_at               timestamptz,
  santa_notice_pending  boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (generation_id, santa_tag),
  UNIQUE (generation_id, child_tag)
);
CREATE TRIGGER assignments_touch BEFORE UPDATE ON santa.assignments
  FOR EACH ROW EXECUTE FUNCTION santa.touch_updated_at();

-- ---------------------------------------------------------------- messages (Child -> Santa)

CREATE TABLE santa.messages (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id       uuid NOT NULL REFERENCES santa.assignments (id) ON DELETE CASCADE,
  -- assignments.version at send time; lets the inbox separate a previous Child's messages.
  assignment_version  integer NOT NULL CHECK (assignment_version > 0),
  body_ct             bytea NOT NULL,
  key_version         smallint NOT NULL CHECK (key_version > 0),
  created_at          timestamptz NOT NULL DEFAULT now(),
  read_at             timestamptz,
  hidden_at           timestamptz
);
CREATE INDEX messages_assignment_idx ON santa.messages (assignment_id, created_at);

-- Who reported is deliberately not stored.
CREATE TABLE santa.message_reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id   uuid NOT NULL UNIQUE REFERENCES santa.messages (id) ON DELETE CASCADE,
  reason       text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
  status       santa.report_status NOT NULL DEFAULT 'open',
  resolved_by  uuid REFERENCES santa.users (id) ON DELETE SET NULL,
  resolved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE santa.user_notices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  kind        santa.notice_kind NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  seen_at     timestamptz
);
CREATE INDEX user_notices_user_idx ON santa.user_notices (user_id, created_at);

-- ---------------------------------------------------------------- dinner voting

CREATE TABLE santa.dinner_options (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label        text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  description  text NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  sort_order   integer NOT NULL DEFAULT 0,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- One vote per person (primary key), changeable until voting closes.
CREATE TABLE santa.dinner_votes (
  user_id     uuid PRIMARY KEY REFERENCES santa.users (id) ON DELETE CASCADE,
  option_id   uuid NOT NULL REFERENCES santa.dinner_options (id) ON DELETE CASCADE,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- break-glass

CREATE TABLE santa.break_glass_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id    uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  target_user_id  uuid NOT NULL REFERENCES santa.users (id) ON DELETE CASCADE,
  scope           santa.break_glass_scope NOT NULL,
  reason          text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 500),
  status          santa.break_glass_status NOT NULL DEFAULT 'pending',
  -- NULL approver is allowed only when there is a single admin (enforced in the app).
  approver_id     uuid REFERENCES santa.users (id) ON DELETE SET NULL,
  decided_at      timestamptz,
  expires_at      timestamptz,
  viewed_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> target_user_id),
  CHECK (approver_id IS NULL OR approver_id <> requester_id)
);

-- ---------------------------------------------------------------- audit log (append-only)

-- No foreign keys on purpose: rows must survive user deletion untouched.
-- Labels are snapshots so the log stays readable after a user is removed.
CREATE TABLE santa.audit_log (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id        uuid,
  actor_label     text,
  action          text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.]{1,63}$'),
  target_user_id  uuid,
  target_label    text,
  reason          text CHECK (reason IS NULL OR char_length(reason) <= 500),
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION santa.audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only (% blocked)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER audit_log_no_update_delete BEFORE UPDATE OR DELETE ON santa.audit_log
  FOR EACH ROW EXECUTE FUNCTION santa.audit_log_append_only();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON santa.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION santa.audit_log_append_only();

-- ---------------------------------------------------------------- rate limiting

CREATE TABLE santa.rate_limits (
  bucket        text NOT NULL CHECK (char_length(bucket) <= 200),
  window_start  timestamptz NOT NULL,
  count         integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);
