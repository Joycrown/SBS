-- A record of pastoral letters actually sent.
--
-- Needed for two reasons the letters cannot work without. A run of four or more missed Sundays
-- writes monthly rather than weekly, which is only decidable by knowing when the last letter went.
-- And a cron that reruns — a retry, a manual trigger, an overlapping schedule — must not write to
-- the same person twice for the same Sunday.
--
-- Not an email log: nothing here records delivery, only the pastoral decision to write. A bounced
-- letter still counts as written, because the alternative is retrying weekly against a dead address.

create table pastoral_letters (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references students (id) on delete cascade,
  -- The Sunday whose absence prompted the letter, so a rerun for that week is recognisable.
  session_date  date not null,
  -- Consecutive Sundays missed at the time of writing; which of the five letters was sent.
  stage         smallint not null check (stage between 1 and 5),
  sent_at       timestamptz not null default now(),

  -- One letter per student per Sunday, whatever calls this and however often.
  unique (student_id, session_date)
);

create index pastoral_letters_student_sent_idx
  on pastoral_letters (student_id, sent_at desc);

comment on table pastoral_letters is
  'One row per pastoral letter written to a student about missed Sundays. Read to decide whether a '
  'letter is due and which one, not to report on email delivery.';

-- ---------------------------------------------------------------------------
-- Access
--
-- Written only by the scheduler through the service role, which bypasses RLS. No policy grants
-- insert to anyone else: a letter is sent by the church, never by a screen.

alter table pastoral_letters enable row level security;

create policy pastoral_letters_read_super_admin
  on pastoral_letters for select
  using (is_super_admin());
