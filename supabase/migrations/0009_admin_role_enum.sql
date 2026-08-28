-- The `admin` role value, alone in its own migration.
--
-- Postgres will not let a new enum value be used in the same transaction that adds it, and the
-- migration runner wraps each file in one. So this file adds the value and the next file uses it.

alter type app_role add value if not exists 'admin';

comment on type app_role is
  'super_admin: the whole school. admin: marks workforce attendance only. workforce: their own class.';
