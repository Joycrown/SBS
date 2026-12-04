-- ---------------------------------------------------------------------------
-- Thursday prep marking closes at 7:30pm.
--
-- An attendance admin may mark the prep register by hand only on the Thursday itself, until 19:30
-- Lagos time. A Super Admin has until midnight, to settle anything left over. Until now the rule
-- lived only on the screen, and the database accepted a hand-mark for any session on any day from
-- anyone who could open the Workforce screen.
--
-- Only hand-marking is held to it. The prep room records online attendance with the service key,
-- which bypasses these policies, so a worker online until the end still has their minutes recorded;
-- so do the absences the workforce letters record.
--
-- Read from the same clock as the 10:15 Sunday register (`church_now`), so the screen and the
-- database close at the same minute.
-- ---------------------------------------------------------------------------

create or replace function prep_marking_open(p_prep_session_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
      from prep_sessions s
     where s.id = p_prep_session_id
       and church_now() >= s.session_date::timestamp
       and church_now() < case
             when (select is_super_admin()) then (s.session_date + 1)::timestamp
             else s.session_date + time '19:30'
           end
  );
$$;

comment on function prep_marking_open(uuid) is
  'Whether prep attendance for this session may be marked by hand now: on its Thursday until 19:30 '
  'Lagos time, or until midnight for a Super Admin.';

-- Replaces 0011's policy. The admin check is wrapped so it runs once per statement (see 0028); the
-- window is per row, since it depends on the row's session.
drop policy if exists prep_attendance_write on prep_attendance;
create policy prep_attendance_write on prep_attendance
  for all to authenticated
  using ((select is_attendance_admin()) and prep_marking_open(prep_session_id))
  with check ((select is_attendance_admin()) and prep_marking_open(prep_session_id));
