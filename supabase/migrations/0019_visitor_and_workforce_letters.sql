-- Letters to visitors and to the workforce, recorded as they are written.
--
-- The same two jobs `pastoral_letters` does for the students' absence letters. A scheduler that
-- reruns — a retry, a manual trigger, Vercel delivering the same cron twice — must not write to
-- anyone twice. And the workforce letters need to know when the last one went, so that a long
-- absence is written to monthly rather than weekly.
--
-- Not an email log: a row is the decision to write, claimed before sending. A bounced letter still
-- counts as written, because the alternative is retrying weekly against a dead address.

create table visitor_letters (
  id          uuid primary key default gen_random_uuid(),
  visitor_id  uuid not null references visitors (id) on delete cascade,
  -- welcome: after the first Sunday. follow_up: once, when they have not come back.
  -- class_welcome: when they are enrolled as a student.
  kind        text not null check (kind in ('welcome', 'follow_up', 'class_welcome')),
  sent_at     timestamptz not null default now(),

  -- Each letter at most once per visitor, ever: a visitor is never written to in a series.
  unique (visitor_id, kind)
);

comment on table visitor_letters is
  'One row per letter written to a visitor. Claimed before sending so no letter goes twice.';

create table workforce_letters (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references profiles (id) on delete cascade,
  kind          text not null
                  check (kind in ('thursday_absence', 'sunday_absence', 'last_free_thursday')),
  -- The Thursday or Sunday that prompted it. Makes a rerun for that week recognisable, and lets the
  -- gap since the last letter be counted in weeks of the calendar rather than hours of a scheduler.
  session_date  date not null,
  -- Which absence letter: the first, or the one for several weeks in a row. Null for the notice
  -- that the year's free Thursdays are spent, which has only one form.
  moment        text check (moment in ('first', 'repeated')),
  sent_at       timestamptz not null default now(),

  unique (profile_id, kind, session_date),
  constraint workforce_letter_moment_matches_kind
    check ((kind = 'last_free_thursday') = (moment is null))
);

create index workforce_letters_profile_kind_idx
  on workforce_letters (profile_id, kind, session_date desc);

comment on table workforce_letters is
  'One row per letter written to a worker about missed days or spent free Thursdays. Read to '
  'decide whether a letter is due, not to report on email delivery.';

-- ---------------------------------------------------------------------------
-- Access
--
-- Written only by the scheduler and the server through the service role, which bypasses RLS. No
-- policy grants insert to anyone else: a letter is sent by the church, never by a screen.

alter table visitor_letters enable row level security;
alter table workforce_letters enable row level security;

create policy visitor_letters_read_super_admin
  on visitor_letters for select
  using (is_super_admin());

create policy workforce_letters_read_super_admin
  on workforce_letters for select
  using (is_super_admin());
