-- 0005_break_glass_enums: new enum values (kept in their own migration, because
-- Postgres can't use a freshly added enum value inside the same transaction).
ALTER TYPE santa.notice_kind ADD VALUE IF NOT EXISTS 'break_glass';
-- Break-glass can also authorise a reset after the draw has been locked.
ALTER TYPE santa.break_glass_scope ADD VALUE IF NOT EXISTS 'reset';
