-- A pretend "today" for the database, matching NEXT_PUBLIC_TODAY_OVERRIDE in the app.
--
-- The register's edit window is enforced in two places: the screens decide what to show, and
-- `session_is_open` decides what may actually be written. Moving only the app's clock unlocks the
-- form and then fails every save with a permission error, which is worse than the form staying
-- locked. Both clocks have to agree.
--
-- Held in a table rather than a GUC so it survives the connection pooling PostgREST does — a
-- `set` on one connection is not seen by the next request.

create table if not exists testing_clock (
  -- Single row, enforced by the constraint below. There is one today.
  id boolean primary key default true constraint testing_clock_single_row check (id),
  pretend_date date not null,
  reason text not null,
  set_at timestamptz not null default now()
);

comment on table testing_clock is
  'When populated, session_is_open treats this date as today. For testing a calendar that has not arrived yet. Must be empty in production.';

alter table testing_clock enable row level security;

-- Readable by anyone signed in, so the app can show that a pretend date is in force. Writable only
-- by a Super Admin, and in practice set by hand during testing rather than from a screen.
drop policy if exists testing_clock_read on testing_clock;
create policy testing_clock_read on testing_clock
  for select using (auth.uid() is not null);

drop policy if exists testing_clock_write on testing_clock;
create policy testing_clock_write on testing_clock
  for all using (is_super_admin()) with check (is_super_admin());

/*
 * The effective date: the pretend one when set, otherwise the real one.
 *
 * Deliberately not `security definer`. It reads a table any signed-in person may read, so it needs
 * no elevation, and a definer function here would be a way to read rows the caller cannot.
 */
create or replace function effective_date()
returns date
language sql
stable
as $$
  select coalesce((select pretend_date from testing_clock limit 1), current_date);
$$;

-- DECISIONS.md: workforce may record a Sunday from that day until the next one arrives. Unchanged
-- except that it now asks `effective_date()` rather than `current_date`.
create or replace function session_is_open(session_date date)
returns boolean
language sql
stable
as $$
  select session_date <= effective_date()
     and effective_date() < session_date + interval '7 days';
$$;
