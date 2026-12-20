-- ---------------------------------------------------------------------------
-- A Super Admin may mark or correct any Thursday that has come, not just until its midnight.
--
-- 0029 closed hand-marking at 7:30pm on the Thursday, and at midnight for a Super Admin. That left
-- no way to put right a Thursday found wrong the next morning, or one the prep room failed to
-- record, short of a database session. A Super Admin now has no closing time: marking opens when
-- the Thursday begins and stays open.
--
-- Attendance admins are unchanged: on the Thursday itself, until 19:30 Lagos time.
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
       and (
         (select is_super_admin())
         or church_now() < s.session_date + time '19:30'
       )
  );
$$;

comment on function prep_marking_open(uuid) is
  'Whether prep attendance for this session may be marked by hand now: on its Thursday until 19:30 '
  'Lagos time, or at any time from that Thursday on for a Super Admin.';
