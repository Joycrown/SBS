-- ---------------------------------------------------------------------------
-- Loading performance: one round trip for the session, and indexes for the
-- lookups every screen makes.
--
-- Every Supabase round trip from a phone on Nigerian mobile data costs
-- ~185ms regardless of how little it asks for, so what makes a screen slow is
-- the *number* of trips, not the SQL. Signing in and opening any page used to
-- cost seven serial trips before a single row of content could render:
--
--   auth.getUser -> profiles -> profile_roles -> class_assignments
--     -> school_years -> classes -> quarters
--
-- Each one had to finish before the next could start, because each needed an
-- id the previous returned. That is ~1.3s of latency on its own, paid again on
-- every navigation. `session_bootstrap` collapses all seven into one.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- The whole session context in a single call.
--
-- security invoker, deliberately: this runs as the caller, so every table it
-- touches is still filtered by the same RLS policies the equivalent queries
-- went through. It is a round-trip optimisation, not a way around the
-- policies, and a forged JWT still reads nothing.
--
-- stable rather than volatile so Postgres may reuse the result within a
-- statement, and so it can be called over PostgREST as a read.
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
    )
  );
$$;

comment on function session_bootstrap(date) is
  'Profile, roles, class assignment, active year and current quarter in one round trip. Runs as the caller, so RLS still applies.';

grant execute on function session_bootstrap(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Indexes for the lookups the screens actually make.
--
-- Each of these backs a filter that ran as a sequential scan. The tables are
-- small enough today that the plan hardly matters, but they are all on the
-- critical path of a page load and they only grow.
-- ---------------------------------------------------------------------------

-- `session_bootstrap` and `actingProfileId` both open with this lookup, so it
-- is the single most frequently executed filter in the app. `auth_user_id` is
-- already unique, which indexes it -- but the unique constraint permits many
-- nulls (an invited profile that has not been claimed), so a partial index
-- keeps the claimed rows it actually searches together.
create index if not exists profiles_auth_user_claimed_idx
  on profiles (auth_user_id) where auth_user_id is not null;

-- Every screen resolves its own profile row by id through RLS.
create index if not exists class_assignments_profile_idx
  on class_assignments (profile_id);

-- `listClasses` and the dashboard filter the year's live classes.
create index if not exists classes_year_active_idx
  on classes (school_year_id) where is_archived = false;

-- The roster reads a class's open enrolments; the existing index covers
-- `class_id` alone and cannot skip the ended rows.
create index if not exists enrollments_class_open_idx
  on enrollments (class_id) where ended_on is null;

-- The dashboard counts enrolment per category across a year's classes.
create index if not exists enrollments_year_idx
  on enrollments (school_year_id);

-- `getSessionForDate` and the dashboard's week lookup filter on the date.
-- The `(class_id, session_date)` unique constraint cannot serve a query that
-- filters by date across many classes, because `class_id` leads it.
create index if not exists class_sessions_date_idx
  on class_sessions (session_date);

-- The register reads every entry for one session; `register_entries_student_idx`
-- leads on `student_id` and cannot serve this.
create index if not exists register_entries_session_idx
  on register_entries (class_session_id);

-- `passContext` lists a year's spendable Thursdays, and `prepStandings`
-- counts consumed passes across them.
create index if not exists prep_sessions_year_idx
  on prep_sessions (school_year_id);

create index if not exists pass_requests_session_idx
  on pass_requests (prep_session_id);

create index if not exists pass_requests_profile_idx
  on pass_requests (profile_id);
