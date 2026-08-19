-- A visitor becomes a person attached to a class, with one attendance row per Sunday, so a
-- returning guest can be marked on the register until they are enrolled on their third visit.

alter table visitors
  drop constraint visitors_class_session_id_fkey,
  drop constraint visitor_visit_number_positive;

alter table visitors
  add column class_id uuid references classes (id) on delete cascade,
  add column school_year_id uuid references school_years (id) on delete cascade,
  add column first_seen_on date,
  alter column class_session_id drop not null;

-- Existing rows: derive the class and year from the session they were captured against.
update visitors v
set class_id = cs.class_id,
    school_year_id = q.school_year_id,
    first_seen_on = cs.session_date
from class_sessions cs
  join quarters q on q.id = cs.quarter_id
where v.class_session_id = cs.id;

alter table visitors
  alter column class_id set not null,
  alter column school_year_id set not null,
  drop column visit_number,
  drop column class_session_id;

create index visitors_class_idx on visitors (class_id);

create table visitor_attendance (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references visitors (id) on delete cascade,
  class_session_id uuid not null references class_sessions (id) on delete cascade,
  attendance attendance_status not null,
  participation_score smallint not null default 0,
  classwork_score smallint not null default 0,
  recorded_by uuid references profiles (id) on delete set null,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint visitor_participation_range check (participation_score between 0 and 20),
  constraint visitor_classwork_range check (classwork_score between 0 and 15),
  -- Same rule as students: an absent visitor scores nothing.
  constraint visitor_absent_scores_zero check (
    attendance <> 'absent' or (participation_score = 0 and classwork_score = 0)
  ),
  unique (visitor_id, class_session_id)
);

create index visitor_attendance_session_idx on visitor_attendance (class_session_id);

-- Visits already recorded become an attended Sunday, since a captured visitor was present.
insert into visitor_attendance (visitor_id, class_session_id, attendance, recorded_by, recorded_at)
select v.id, cs.id, 'present', v.recorded_by, v.created_at
from visitors v
  join class_sessions cs on cs.class_id = v.class_id and cs.session_date = v.first_seen_on;
