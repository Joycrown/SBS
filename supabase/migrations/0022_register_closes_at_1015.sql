-- Register marking closes at 10:15am on the Sunday itself.
--
-- Until now the class workforce could record a Sunday for seven days, until the next one arrived.
-- The register is now taken in the room or not at all: it opens on the Sunday and closes at 10:15
-- that morning, Lagos time. After that only a Super Admin can change it, from the student profile,
-- exactly as for any closed Sunday before.
--
-- The app decides what the screens offer (`sessionAccess` in src/lib/domain/sessionAccess.ts) and
-- this decides what may be written. The two must close at the same minute — a screen that stays open
-- past 10:15 would accept marks the database then refuses one by one.

-- ---------------------------------------------------------------------------
-- The testing clock learns the time of day
-- ---------------------------------------------------------------------------

-- With only a pretend date, a cutoff on the real clock would lock every register on staging from
-- 10:15 each morning, whatever date was being pretended. Null means "the real time of day".
alter table testing_clock add column if not exists pretend_time time;

comment on column testing_clock.pretend_time is
  'When set, the time of day session_is_open treats as now, in Lagos. Matches '
  'NEXT_PUBLIC_TIME_OVERRIDE in the app. Null uses the real time.';

/*
 * The church's clock: the date and time in Lagos, or the testing clock's pretend ones where set.
 *
 * Lagos rather than `current_date`, which is the server's UTC date. That was harmless for a window
 * a week long, but a cutoff on the morning of a single day has to be read on the church's own clock.
 *
 * Not `security definer`, for the reason `effective_date` is not: testing_clock is readable by
 * anyone signed in, so this needs no elevation.
 */
create or replace function church_now()
returns timestamp
language sql
stable
as $$
  select
    coalesce((select pretend_date from testing_clock limit 1), (now() at time zone 'Africa/Lagos')::date)
    + coalesce((select pretend_time from testing_clock limit 1), (now() at time zone 'Africa/Lagos')::time);
$$;

comment on function church_now() is
  'Now in Africa/Lagos as a local timestamp, or the testing clock''s pretend date and time.';

-- The same signature, so every policy calling it in 0003 picks up the new rule without being
-- rewritten: class_sessions (offering), register_entries and visitor_attendance.
create or replace function session_is_open(session_date date)
returns boolean
language sql
stable
as $$
  select church_now() >= session_date::timestamp
     and church_now() < session_date + time '10:15';
$$;

comment on function session_is_open(date) is
  'Whether the class workforce may still write this Sunday: only on the day, until 10:15am Lagos '
  'time. Super Admin policies do not consult it.';
