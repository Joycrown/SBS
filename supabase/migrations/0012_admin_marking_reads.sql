-- The last two reads the marking screen needs, which 0011 missed.
--
-- 0011 opened profiles, roles, class assignments and the two attendance tables to an admin. Running
-- the screen as an admin showed two things still closed, and one of them is not cosmetic.

-- ---------------------------------------------------------------------------
-- Who is attending online this Thursday.
--
-- The screen hides the Present/Absent buttons for anyone the prep room measures — always-remote
-- workers and anyone who took a free Thursday. It learns who that is from pass_requests. Closed to
-- an admin, the query returns nothing, every one of those people looks markable by hand, and a
-- clerical mark silently replaces a measured attendance. Read only: granting a pass stays with
-- Super Admin, which pass_requests_admin_write already enforces.
-- ---------------------------------------------------------------------------

drop policy if exists pass_requests_read on pass_requests;
create policy pass_requests_read on pass_requests
  for select to authenticated
  using (is_super_admin() or is_attendance_admin() or profile_id = current_profile_id());

-- ---------------------------------------------------------------------------
-- Sundays the school has held.
--
-- The denominator in "4 of 6 Sundays" counts distinct class_sessions dates. An admin who cannot read
-- that table sees every worker as "0 of 0". This grants the dates, not the register: nothing here
-- lets an admin read or write a student's attendance.
-- ---------------------------------------------------------------------------

drop policy if exists class_sessions_read on class_sessions;
create policy class_sessions_read on class_sessions
  for select to authenticated
  using (is_super_admin() or is_attendance_admin() or class_id in (select my_class_ids()));
