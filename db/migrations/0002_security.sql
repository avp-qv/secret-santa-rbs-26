-- 0002_security: database roles, grants and row-level security.
--
-- Nobody but the app server talks to this database. The server connects as
-- `santa_app`, which is not the owner, cannot bypass RLS, and only has the
-- privileges it needs. Every other role (PUBLIC, and any hosting-provider
-- roles such as anon/authenticated) gets nothing: no schema usage, no table
-- grants, and RLS is enabled with policies for santa_app only.
--
-- The login password for santa_app is set by scripts/migrate.ts from the
-- APP_DB_PASSWORD env var, never stored in a migration.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'santa_app') THEN
    CREATE ROLE santa_app NOLOGIN;
  END IF;
END;
$$;
-- Managed hosts (Neon) don't let the owner ALTER these attributes, and a new role has them off
-- already. Verify instead of setting, so the migration fails if the role is ever privileged.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'santa_app'
      AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication)
  ) THEN
    RAISE EXCEPTION 'santa_app must not have superuser, createdb, createrole, bypassrls or replication';
  END IF;
END;
$$;
ALTER ROLE santa_app SET search_path = santa, pg_catalog;
ALTER ROLE santa_app SET statement_timeout = '10s';

-- ---------------------------------------------------------------- lock everything down first

REVOKE ALL ON SCHEMA santa FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA santa FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA santa FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA santa FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA santa REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA santa REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA santa REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Hosted Postgres (Supabase etc.) ships API roles; make sure they get nothing.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA santa FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA santa FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA santa FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA santa FROM %I', r);
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------- app privileges (least privilege)

GRANT USAGE ON SCHEMA santa TO santa_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  santa.users,
  santa.sessions,
  santa.wishlist_items,
  santa.assignments,
  santa.messages,
  santa.user_notices,
  santa.dinner_options,
  santa.dinner_votes,
  santa.rate_limits
TO santa_app;

GRANT SELECT, UPDATE ON santa.event_settings TO santa_app;
GRANT SELECT, INSERT, DELETE ON santa.exclusions TO santa_app;
GRANT SELECT, INSERT, UPDATE ON santa.generations TO santa_app;
GRANT SELECT, INSERT, UPDATE ON santa.message_reports TO santa_app;
GRANT SELECT, INSERT, UPDATE ON santa.break_glass_requests TO santa_app;
-- Append-only: no UPDATE, DELETE or TRUNCATE (a trigger also blocks them for everyone).
GRANT SELECT, INSERT ON santa.audit_log TO santa_app;

-- ---------------------------------------------------------------- row-level security

-- Enable RLS on every table in the schema. Only santa_app gets policies, so any
-- other non-owner role sees zero rows even if it were ever granted access.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'santa' LOOP
    EXECUTE format('ALTER TABLE santa.%I ENABLE ROW LEVEL SECURITY', t);
    IF t <> 'audit_log' THEN
      EXECUTE format(
        'CREATE POLICY app_access ON santa.%I TO santa_app USING (true) WITH CHECK (true)', t);
    END IF;
  END LOOP;
END;
$$;

CREATE POLICY app_read ON santa.audit_log FOR SELECT TO santa_app USING (true);
CREATE POLICY app_append ON santa.audit_log FOR INSERT TO santa_app WITH CHECK (true);
