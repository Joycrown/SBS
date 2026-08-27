-- Row Level Security for the SBS platform.
--
-- Access rules live here rather than in application code, so no route, client query or future
-- app can bypass them. Two roles exist: super_admin sees and edits everything; workforce is
-- scoped to the class they are assigned to for the active school year, and may only write a
-- register inside its seven-day window.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The signed-in profile, resolved from the Supabase auth user.
create or replace function current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from profiles where auth_user_id = auth.uid();
$$;

create or replace function is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from profile_roles
    where profile_id = current_profile_id()
      and role = 'super_admin'
  );
$$;

-- Classes the signed-in person is assigned to in the active school year.
create or replace function my_class_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select ca.class_id
  from class_assignments ca
    join school_years sy on sy.id = ca.school_year_id
  where ca.profile_id = current_profile_id()
    and sy.status = 'active';
$$;

-- DECISIONS.md: workforce may record a Sunday from that day until the next one arrives.
create or replace function session_is_open(session_date date)
returns boolean
language sql
stable
as $$
  select session_date <= current_date
     and current_date < session_date + interval '7 days';
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere. Without a policy a table is deny-all, which is the safe default.
-- ---------------------------------------------------------------------------

alter table profiles            enable row level security;
alter table profile_roles       enable row level security;
alter table invitations         enable row level security;
alter table categories          enable row level security;
alter table school_years        enable row level security;
alter table quarters            enable row level security;
alter table classes             enable row level security;
alter table class_assignments   enable row level security;
alter table students            enable row level security;
alter table enrollments         enable row level security;
alter table class_sessions      enable row level security;
alter table register_entries    enable row level security;
alter table visitors            enable row level security;
alter table visitor_attendance  enable row level security;
alter table prep_sessions       enable row level security;
alter table prep_attendance     enable row level security;
alter table prep_access_tokens  enable row level security;
alter table pass_requests       enable row level security;
alter table sunday_attendance   enable row level security;
alter table audit_log           enable row level security;

-- ---------------------------------------------------------------------------
-- Reference data: readable by any signed-in member, written only by Super Admin.
-- ---------------------------------------------------------------------------

create policy categories_read on categories
  for select to authenticated using (true);

create policy school_years_read on school_years
  for select to authenticated using (true);
create policy school_years_write on school_years
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy quarters_read on quarters
  for select to authenticated using (true);
create policy quarters_write on quarters
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy classes_read on classes
  for select to authenticated using (true);
create policy classes_write on classes
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

-- A worker sees their own profile and anyone assigned to their class; Super Admin sees all.
create policy profiles_read on profiles
  for select to authenticated
  using (
    is_super_admin()
    or id = current_profile_id()
    or exists (
      select 1 from class_assignments ca
      where ca.profile_id = profiles.id
        and ca.class_id in (select my_class_ids())
    )
  );

create policy profiles_self_update on profiles
  for update to authenticated
  using (id = current_profile_id())
  with check (id = current_profile_id());

create policy profiles_admin_write on profiles
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy profile_roles_read on profile_roles
  for select to authenticated
  using (is_super_admin() or profile_id = current_profile_id());
create policy profile_roles_write on profile_roles
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- Invitations are administrative only: a claim runs through a service-role route, not the client.
create policy invitations_admin on invitations
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy class_assignments_read on class_assignments
  for select to authenticated
  using (
    is_super_admin()
    or profile_id = current_profile_id()
    or class_id in (select my_class_ids())
  );
create policy class_assignments_write on class_assignments
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- ---------------------------------------------------------------------------
-- Students and enrolments
-- ---------------------------------------------------------------------------

-- The rule that matters most: a teacher reads only students enrolled in their own class.
create policy students_read on students
  for select to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from enrollments e
      where e.student_id = students.id
        and e.ended_on is null
        and e.class_id in (select my_class_ids())
    )
  );

-- Class workforce may correct any profile field of their own students. Scores live elsewhere.
create policy students_update on students
  for update to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from enrollments e
      where e.student_id = students.id
        and e.ended_on is null
        and e.class_id in (select my_class_ids())
    )
  )
  with check (
    is_super_admin()
    or exists (
      select 1 from enrollments e
      where e.student_id = students.id
        and e.ended_on is null
        and e.class_id in (select my_class_ids())
    )
  );

create policy students_insert on students
  for insert to authenticated
  with check (is_super_admin() or exists (select 1 from my_class_ids()));

create policy students_delete on students
  for delete to authenticated using (is_super_admin());

create policy enrollments_read on enrollments
  for select to authenticated
  using (is_super_admin() or class_id in (select my_class_ids()));

create policy enrollments_write on enrollments
  for all to authenticated
  using (is_super_admin() or class_id in (select my_class_ids()))
  with check (is_super_admin() or class_id in (select my_class_ids()));

-- ---------------------------------------------------------------------------
-- Sessions and the register
-- ---------------------------------------------------------------------------

create policy class_sessions_read on class_sessions
  for select to authenticated
  using (is_super_admin() or class_id in (select my_class_ids()));

-- Offering is written with the register, so the same seven-day window applies.
create policy class_sessions_update on class_sessions
  for update to authenticated
  using (
    is_super_admin()
    or (class_id in (select my_class_ids()) and session_is_open(session_date))
  )
  with check (
    is_super_admin()
    or (class_id in (select my_class_ids()) and session_is_open(session_date))
  );

create policy class_sessions_admin_write on class_sessions
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy register_entries_read on register_entries
  for select to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from class_sessions cs
      where cs.id = register_entries.class_session_id
        and cs.class_id in (select my_class_ids())
    )
  );

-- Workforce write only inside the window; Super Admin edits any Sunday at any time.
create policy register_entries_write on register_entries
  for all to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from class_sessions cs
      where cs.id = register_entries.class_session_id
        and cs.class_id in (select my_class_ids())
        and session_is_open(cs.session_date)
    )
  )
  with check (
    is_super_admin()
    or exists (
      select 1 from class_sessions cs
      where cs.id = register_entries.class_session_id
        and cs.class_id in (select my_class_ids())
        and session_is_open(cs.session_date)
    )
  );

-- ---------------------------------------------------------------------------
-- Visitors
-- ---------------------------------------------------------------------------

create policy visitors_read on visitors
  for select to authenticated
  using (is_super_admin() or class_id in (select my_class_ids()));

create policy visitors_write on visitors
  for all to authenticated
  using (is_super_admin() or class_id in (select my_class_ids()))
  with check (is_super_admin() or class_id in (select my_class_ids()));

create policy visitor_attendance_read on visitor_attendance
  for select to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from class_sessions cs
      where cs.id = visitor_attendance.class_session_id
        and cs.class_id in (select my_class_ids())
    )
  );

create policy visitor_attendance_write on visitor_attendance
  for all to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from class_sessions cs
      where cs.id = visitor_attendance.class_session_id
        and cs.class_id in (select my_class_ids())
        and session_is_open(cs.session_date)
    )
  )
  with check (
    is_super_admin()
    or exists (
      select 1 from class_sessions cs
      where cs.id = visitor_attendance.class_session_id
        and cs.class_id in (select my_class_ids())
        and session_is_open(cs.session_date)
    )
  );

-- ---------------------------------------------------------------------------
-- Prep class and workforce attendance
-- ---------------------------------------------------------------------------

create policy prep_sessions_read on prep_sessions
  for select to authenticated using (true);
create policy prep_sessions_write on prep_sessions
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- A worker sees only their own prep record; Super Admin sees the whole room.
create policy prep_attendance_read on prep_attendance
  for select to authenticated
  using (is_super_admin() or profile_id = current_profile_id());
create policy prep_attendance_write on prep_attendance
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy prep_access_tokens_read on prep_access_tokens
  for select to authenticated
  using (is_super_admin() or profile_id = current_profile_id());
create policy prep_access_tokens_write on prep_access_tokens
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- A worker may request their own free Thursday; only Super Admin may grant an extra pass.
create policy pass_requests_read on pass_requests
  for select to authenticated
  using (is_super_admin() or profile_id = current_profile_id());

create policy pass_requests_self_insert on pass_requests
  for insert to authenticated
  with check (
    profile_id = current_profile_id()
    and consumed_allowance = true
    and granted_by is null
  );

create policy pass_requests_admin_write on pass_requests
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

create policy sunday_attendance_read on sunday_attendance
  for select to authenticated
  using (is_super_admin() or profile_id = current_profile_id());
create policy sunday_attendance_write on sunday_attendance
  for all to authenticated using (is_super_admin()) with check (is_super_admin());

-- ---------------------------------------------------------------------------
-- Audit log: readable by Super Admin, and immutable to everyone. Entries are written by
-- triggers running as the table owner, never by a client.
-- ---------------------------------------------------------------------------

create policy audit_log_read on audit_log
  for select to authenticated using (is_super_admin());
