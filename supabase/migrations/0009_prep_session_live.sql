-- A prep session is either under way or it is not, and everyone waiting should be able to tell.
--
-- Without this the room looks identical whether the class has begun or nobody has arrived yet, so a
-- worker who joins early sees an empty room and cannot tell which it is. A Super Admin starts the
-- session; until then the room shows a waiting state rather than pretending to be live.

alter table prep_sessions
  add column started_at timestamptz,
  add column started_by uuid references profiles (id) on delete set null,
  add column ended_at timestamptz;

comment on column prep_sessions.started_at is
  'When a Super Admin opened the session. Null means the class has not begun.';

comment on column prep_sessions.started_by is
  'The Super Admin who opened it, kept so the action has an author.';

comment on column prep_sessions.ended_at is
  'When it was closed. Set only after started_at, so a session cannot end before it begins.';

alter table prep_sessions
  add constraint prep_session_ends_after_start
    check (ended_at is null or (started_at is not null and ended_at >= started_at));

-- Starting and ending is a Super Admin action. Workers read the state to know whether to wait,
-- which the existing read policy already allows.
drop policy if exists prep_sessions_write on prep_sessions;
create policy prep_sessions_write on prep_sessions
  for all to authenticated using (is_super_admin()) with check (is_super_admin());
