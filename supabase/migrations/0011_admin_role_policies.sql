-- An `admin` role that may mark workforce attendance, and nothing else.
--
-- Super Admin is the whole school: students, classes, the year, the reshuffle. Marking who turned up
-- on Thursday and Sunday is a clerical job that does not need any of that, so it becomes its own
-- role. A Super Admin grants it.
--
-- Deliberately narrow. An admin can read the workforce roster and the calendar because a marking
-- screen is useless without them, and can write the two attendance tables. Students, offerings,
-- classes, the school year and the audit log stay closed.

-- ---------------------------------------------------------------------------
-- The helper the policies read.
--
-- Separate from is_super_admin() rather than folded into it: a Super Admin is an admin for every
-- purpose, but the reverse must never be true, and one function returning true for both would make
-- that mistake easy to write.
-- ---------------------------------------------------------------------------

create or replace function is_attendance_admin()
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
      and role in ('admin', 'super_admin')
  );
$$;

comment on function is_attendance_admin is
  'True for admin and super_admin. Use only where marking workforce attendance is the whole grant.';

-- ---------------------------------------------------------------------------
-- Writing attendance.
-- ---------------------------------------------------------------------------

drop policy if exists prep_attendance_write on prep_attendance;
create policy prep_attendance_write on prep_attendance
  for all to authenticated
  using (is_attendance_admin()) with check (is_attendance_admin());

drop policy if exists sunday_attendance_write on sunday_attendance;
create policy sunday_attendance_write on sunday_attendance
  for all to authenticated
  using (is_attendance_admin()) with check (is_attendance_admin());

-- Reading it back, so a marking screen can show who is already marked.
drop policy if exists prep_attendance_read on prep_attendance;
create policy prep_attendance_read on prep_attendance
  for select to authenticated
  using (is_attendance_admin() or profile_id = current_profile_id());

drop policy if exists sunday_attendance_read on sunday_attendance;
create policy sunday_attendance_read on sunday_attendance
  for select to authenticated
  using (is_attendance_admin() or profile_id = current_profile_id());

-- ---------------------------------------------------------------------------
-- Reads a marking screen cannot work without.
--
-- Read only, and no more than the screen needs: the workforce roster to list people, their class
-- assignments to label the rows, and the Thursday calendar to know which session is being marked.
-- ---------------------------------------------------------------------------

drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles
  for select to authenticated
  using (
    is_super_admin()
    or is_attendance_admin()
    or id = current_profile_id()
    or exists (
      select 1
      from class_assignments mine
      join class_assignments theirs on theirs.class_id = mine.class_id
       and theirs.school_year_id = mine.school_year_id
      where mine.profile_id = current_profile_id()
        and theirs.profile_id = profiles.id
    )
  );

drop policy if exists profile_roles_read on profile_roles;
create policy profile_roles_read on profile_roles
  for select to authenticated
  using (is_super_admin() or is_attendance_admin() or profile_id = current_profile_id());

drop policy if exists class_assignments_read on class_assignments;
create policy class_assignments_read on class_assignments
  for select to authenticated
  using (is_super_admin() or is_attendance_admin() or profile_id = current_profile_id());

-- Granting a role stays with Super Admin. An admin who could write profile_roles could make
-- themselves a Super Admin, which would make the whole distinction decorative.
drop policy if exists profile_roles_write on profile_roles;
create policy profile_roles_write on profile_roles
  for all to authenticated using (is_super_admin()) with check (is_super_admin());
