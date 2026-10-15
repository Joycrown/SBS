-- Open marking for testing environments, in place of the testing clock.
--
-- The testing clock (0014, 0022) made the database pretend it was another date and time, paired
-- with NEXT_PUBLIC_TODAY_OVERRIDE in the app. Both are gone. Testing now leaves the clock alone and
-- lifts the rule instead: on a database where open marking is switched on, the class workforce may
-- mark any Sunday — past, present or future — at any time. Production never has it switched on, so
-- there a register opens on its Sunday and closes at 10:15 that morning, Lagos time.
--
-- The app has the matching half, NEXT_PUBLIC_OPEN_MARKING, which decides what the screens offer.
-- This decides what may be written. Switch both, or neither: a screen open where the database is
-- not offers marks it then refuses.

-- ---------------------------------------------------------------------------
-- The switch
-- ---------------------------------------------------------------------------

create table if not exists marking_policy (
  -- Single row, enforced by the constraint below.
  id boolean primary key default true constraint marking_policy_single_row check (id),
  is_open boolean not null default false,
  reason text not null,
  set_at timestamptz not null default now()
);

comment on table marking_policy is
  'When is_open, the class workforce may mark any Sunday at any time. For testing environments only; '
  'production has no row, which means the 10:15am rule applies. Set with scripts/open-marking.mjs.';

alter table marking_policy enable row level security;

-- Readable by anyone signed in, because `session_is_open` runs as the caller and has to see it.
-- No write policy at all: not even a Super Admin can open marking from the app. It is changed only
-- over a direct database connection, by the script, which refuses a production environment.
drop policy if exists marking_policy_read on marking_policy;
create policy marking_policy_read on marking_policy
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- The clock, without pretending
-- ---------------------------------------------------------------------------

-- Now in Lagos, and nothing else. Redefined before the testing clock is dropped, since 0022's
-- version reads from it.
create or replace function church_now()
returns timestamp
language sql
stable
as $$
  select now() at time zone 'Africa/Lagos';
$$;

comment on function church_now() is 'Now in Africa/Lagos as a local timestamp.';

/*
 * The rule every register write policy calls (0003): open marking where it is switched on,
 * otherwise only on the Sunday itself until 10:15am.
 *
 * Same signature, so the policies on class_sessions, register_entries and visitor_attendance pick
 * this up without being rewritten.
 */
create or replace function session_is_open(session_date date)
returns boolean
language sql
stable
as $$
  select coalesce((select is_open from marking_policy limit 1), false)
      or (
        church_now() >= session_date::timestamp
        and church_now() < session_date + time '10:15'
      );
$$;

comment on function session_is_open(date) is
  'Whether the class workforce may write this Sunday: any time where marking_policy is open, '
  'otherwise only on the day until 10:15am Lagos time. Super Admin policies do not consult it.';

-- ---------------------------------------------------------------------------
-- The testing clock goes
-- ---------------------------------------------------------------------------

-- A pretend date left behind here would keep every register on it closed or open by a date the
-- app no longer believes, so it is removed rather than left unused.
drop function if exists effective_date();
drop table if exists testing_clock;
