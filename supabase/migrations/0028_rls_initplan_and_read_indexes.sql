-- ---------------------------------------------------------------------------
-- Loading performance, on the database side.
--
-- 0017 cut the number of round trips a screen makes. This makes each of those
-- trips cheaper, in three parts:
--
--   1. RLS helpers evaluated once per query instead of once per row.
--   2. Indexes for filters that still ran as sequential scans.
--   3. session_bootstrap also returns the active year's quarters, so the
--      first screen to need the calendar does not spend a trip fetching it.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. RLS helpers, once per query
--
-- Every policy calls is_super_admin(), is_attendance_admin() or
-- current_profile_id() bare. Postgres does not remember a function's result
-- from one row to the next, stable or not, so a bare call runs again for every
-- row the query touches — and each of these is a security definer function
-- that looks up profiles and profile_roles. A Super Admin reading a quarter's
-- register entries paid two index lookups per entry just to be told, again,
-- that they are a Super Admin. Embedded tables pay it again for their rows.
--
-- Wrapped in a scalar subquery, the call becomes an initplan: evaluated once
-- when the query starts and reused for every row. None of these functions
-- depends on the row, so the result is identical; only the cost changes. This
-- is Supabase's own advice, and its linter reports bare calls as
-- `auth_rls_initplan`.
--
-- Done by rewriting each policy's stored expression rather than restating every
-- policy by hand. The policies have been redefined across a dozen migrations,
-- and copying their current text out by hand is how a security rule gets
-- quietly changed. The stored expression is what Postgres itself deparses for
-- pg_dump, so it parses back to the same policy, and only the calls are
-- touched.
--
-- The pattern skips a call already wrapped (deparsed as `( SELECT fn() AS fn)`)
-- and the tail of a schema-qualified name, so running this twice changes
-- nothing the second time.
-- ---------------------------------------------------------------------------

do $$
declare
  pattern constant text :=
    '(?<!SELECT )(?<![[:alnum:]_.])'
    '((?:public\.)?(?:is_super_admin|is_attendance_admin|current_profile_id)\(\)|auth\.uid\(\))';
  entry record;
  wrapped text;
begin
  for entry in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and (qual ~ pattern or with_check ~ pattern)
  loop
    if entry.qual ~ pattern then
      wrapped := regexp_replace(entry.qual, pattern, '(select \1)', 'g');
      execute format(
        'alter policy %I on %I.%I using (%s)',
        entry.policyname, entry.schemaname, entry.tablename, wrapped
      );
    end if;

    if entry.with_check ~ pattern then
      wrapped := regexp_replace(entry.with_check, pattern, '(select \1)', 'g');
      execute format(
        'alter policy %I on %I.%I with check (%s)',
        entry.policyname, entry.schemaname, entry.tablename, wrapped
      );
    end if;
  end loop;

  -- Fails the migration, and so rolls it back, rather than leaving a policy
  -- half done.
  if exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and (qual ~ pattern or with_check ~ pattern)
  ) then
    raise exception 'A policy still calls an RLS helper per row after rewriting';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Indexes for filters that still scanned
-- ---------------------------------------------------------------------------

-- A student's history across years, and the students_read policy, look up
-- enrolments by student. enrollments_one_open_per_year leads on student_id but
-- is partial, so it cannot serve a lookup that includes ended enrolments.
create index if not exists enrollments_student_idx
  on enrollments (student_id);

-- The dashboard counts the year's convertible visitors, and the visitor
-- reports list a year's visitors.
create index if not exists visitors_year_idx
  on visitors (school_year_id);

-- Workforce attendance for one Sunday across the year. The unique constraint
-- leads on profile_id, so it cannot serve a lookup by date.
create index if not exists sunday_attendance_year_date_idx
  on sunday_attendance (school_year_id, session_date);

-- The Sunday report and the class pages read a year's class workforce. The
-- unique constraint leads on profile_id.
create index if not exists class_assignments_year_idx
  on class_assignments (school_year_id);

-- A worker's own prep record. The unique constraint leads on prep_session_id.
create index if not exists prep_attendance_profile_idx
  on prep_attendance (profile_id);

-- ---------------------------------------------------------------------------
-- 3. session_bootstrap returns the year's quarters
--
-- Unchanged from 0017 except for the `quarters` key. The Sunday report, the
-- register, class history, reports and the live page all open by listing the
-- quarters, and the shell already has the year in hand. Returning them here
-- lets the client file them alongside the year, so none of those screens has
-- to wait for them. An older client ignores the extra key.
-- ---------------------------------------------------------------------------

create or replace function session_bootstrap(on_date date)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with me as (
    select p.id, p.full_name, p.phone, p.email, p.gender,
           p.is_always_remote, p.is_active, p.auth_user_id, p.created_at
      from profiles p
     where p.auth_user_id = auth.uid()
     limit 1
  ),
  year as (
    select y.* from school_years y where y.status = 'active' limit 1
  ),
  -- Scoped to the active year: a past year's class must not grant access now.
  assignment as (
    select a.*
      from class_assignments a
      join me on me.id = a.profile_id
      join year on year.id = a.school_year_id
     limit 1
  )
  select jsonb_build_object(
    'profile', (select to_jsonb(me) from me),
    'roles', coalesce(
      (select jsonb_agg(r.role order by r.role)
         from profile_roles r join me on me.id = r.profile_id),
      '[]'::jsonb
    ),
    'assignment', (select to_jsonb(assignment) from assignment),
    'assigned_class', (
      select jsonb_build_object(
        'class', to_jsonb(c),
        'category', to_jsonb(cat),
        'enrolled_count', (
          select count(*) from enrollments e
           where e.class_id = c.id and e.ended_on is null
        )
      )
        from classes c
        join categories cat on cat.id = c.category_id
        join assignment on assignment.class_id = c.id
    ),
    'year', (select to_jsonb(year) from year),
    'quarter', (
      select to_jsonb(q)
        from quarters q
        join year on year.id = q.school_year_id
       where on_date between q.starts_on and q.ends_on
       limit 1
    ),
    'quarters', coalesce(
      (select jsonb_agg(to_jsonb(q) order by q.ordinal)
         from quarters q
         join year on year.id = q.school_year_id),
      '[]'::jsonb
    )
  );
$$;

comment on function session_bootstrap(date) is
  'Profile, roles, class assignment, active year, current quarter and the year''s quarters in one round trip. Runs as the caller, so RLS still applies.';
