-- The live attendance page: a running count for one Sunday, visible to everyone signed in.
--
-- Two pieces, because RLS stands in the way of the obvious one. A teacher can read only their own
-- class's register, so neither a query nor a realtime subscription on register_entries can give
-- them the whole school: realtime applies the same policies per subscriber, and would deliver each
-- teacher their own class's marks and nothing else.
--
--   live_sunday_attendance  counts per class, through SECURITY DEFINER, returning numbers only.
--   live_attendance_pulse   one row per Sunday, touched whenever a mark for it changes, readable
--                           by everyone and published to realtime. It carries no data; it tells
--                           the page that the counts have moved and it should ask again.

-- ---------------------------------------------------------------------------
-- The count
-- ---------------------------------------------------------------------------

/*
 * Per class for one Sunday: who is on the roll, who has been marked, who came, and visitors.
 *
 * SECURITY DEFINER so a teacher sees the whole school's numbers. It returns counts and class names
 * only — never a student, a score or anything a teacher could not already be told on the day.
 *
 * Late counts as attended: they came. The roll is the roster as it stood on that Sunday, so a
 * student joining afterwards never lowers a past Sunday's turnout.
 */
create or replace function live_sunday_attendance(p_session_date date)
  returns table (
    class_id uuid,
    class_name text,
    category_name text,
    category_order smallint,
    enrolled integer,
    marked integer,
    attended integer,
    visitors integer
  )
  language sql
  stable
  security definer
  set search_path to 'public'
as $$
  select
    c.id,
    c.name,
    cat.name,
    cat.display_order,
    (
      select count(*)::integer
      from enrollments e
      where e.class_id = c.id
        and e.started_on <= p_session_date
        and (e.ended_on is null or e.ended_on >= p_session_date)
    ),
    (select count(*)::integer from register_entries r where r.class_session_id = cs.id),
    (
      select count(*)::integer
      from register_entries r
      where r.class_session_id = cs.id and r.attendance <> 'absent'
    ),
    (
      select count(*)::integer
      from visitor_attendance v
      where v.class_session_id = cs.id and v.attendance <> 'absent'
    )
  from classes c
  join school_years sy on sy.id = c.school_year_id and sy.status = 'active'
  join categories cat on cat.id = c.category_id
  join class_sessions cs on cs.class_id = c.id and cs.session_date = p_session_date
  where not c.is_archived
    -- Signed in is not enough on its own: the caller must be someone the school knows.
    and current_profile_id() is not null
  order by cat.display_order, c.name;
$$;

comment on function live_sunday_attendance(date) is
  'Per-class counts for one Sunday of the active year, for the live attendance page. Numbers and '
  'class names only, so any signed-in member of the school may call it.';

revoke all on function live_sunday_attendance(date) from public;
grant execute on function live_sunday_attendance(date) to authenticated;

-- ---------------------------------------------------------------------------
-- The pulse
-- ---------------------------------------------------------------------------

create table if not exists live_attendance_pulse (
  session_date date primary key,
  changed_at timestamptz not null default now()
);

comment on table live_attendance_pulse is
  'One row per Sunday, touched whenever a student or visitor mark for it changes. Carries no '
  'attendance itself: it is published to supabase_realtime so the live page knows when to recount.';

alter table live_attendance_pulse enable row level security;

-- Readable by everyone signed in, which is what lets realtime deliver it to every subscriber.
-- Nobody writes it directly: only the trigger below does, as its owner.
drop policy if exists live_attendance_pulse_read on live_attendance_pulse;
create policy live_attendance_pulse_read on live_attendance_pulse
  for select to authenticated using (true);

/*
 * Touches the pulse for the Sunday a changed mark belongs to.
 *
 * TG_OP is checked rather than reading `coalesce(new..., old...)`: on a delete NEW is null, and
 * reading through it is exactly the kind of thing that works until a version changes.
 */
create or replace function pulse_live_attendance()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_session uuid;
begin
  if tg_op = 'DELETE' then
    v_session := old.class_session_id;
  else
    v_session := new.class_session_id;
  end if;

  insert into live_attendance_pulse (session_date, changed_at)
  select cs.session_date, now()
  from class_sessions cs
  where cs.id = v_session
  on conflict (session_date) do update set changed_at = excluded.changed_at;

  return null;
end;
$$;

/*
 * Inserts and deletes always move a count. An update only does when attendance itself changed:
 * re-scoring participation or classwork leaves every number on the page as it was, and should not
 * send every open screen back to the database.
 */
drop trigger if exists register_entries_live_pulse on register_entries;
create trigger register_entries_live_pulse
  after insert or delete on register_entries
  for each row
  execute function pulse_live_attendance();

drop trigger if exists register_entries_live_pulse_update on register_entries;
create trigger register_entries_live_pulse_update
  after update on register_entries
  for each row
  when (old.attendance is distinct from new.attendance)
  execute function pulse_live_attendance();

drop trigger if exists visitor_attendance_live_pulse on visitor_attendance;
create trigger visitor_attendance_live_pulse
  after insert or delete on visitor_attendance
  for each row
  execute function pulse_live_attendance();

drop trigger if exists visitor_attendance_live_pulse_update on visitor_attendance;
create trigger visitor_attendance_live_pulse_update
  after update on visitor_attendance
  for each row
  when (old.attendance is distinct from new.attendance)
  execute function pulse_live_attendance();

-- See 0019_pass_requests_realtime.sql: an unpublished table subscribes happily and never speaks.
alter publication supabase_realtime add table live_attendance_pulse;
