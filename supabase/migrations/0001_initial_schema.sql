-- SBS Digital Platform — initial schema
-- Rules encoded here are defined in docs/DECISIONS.md.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type category_code as enum ('adults', 'youths', 'teenagers', 'children');
create type app_role as enum ('super_admin', 'workforce');
create type class_position as enum ('teacher', 'secretary');
create type attendance_status as enum ('present', 'late', 'absent');
create type prep_session_mode as enum ('physical', 'online', 'combined');
create type prep_attendance_source as enum ('manual', 'self_checkin', 'webhook', 'auto_absent');
create type pass_request_status as enum ('requested', 'granted', 'consumed', 'expired');
create type gender as enum ('male', 'female');
create type school_year_status as enum ('draft', 'active', 'closed');
create type enrollment_end_reason as enum ('year_ended', 'moved_category', 'left_school', 'removed');
create type invitation_status as enum ('pending', 'claimed', 'expired', 'revoked');
create type audit_action as enum ('insert', 'update', 'delete');

-- ---------------------------------------------------------------------------
-- School year and quarters
-- ---------------------------------------------------------------------------

create table school_years (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  starts_on date not null,
  ends_on date not null,
  status school_year_status not null default 'draft',
  free_thursday_allowance smallint not null default 5,
  weekly_grant_allowance smallint not null default 2,
  created_at timestamptz not null default now(),
  constraint school_year_dates_ordered check (ends_on > starts_on),
  constraint school_year_allowances_non_negative
    check (free_thursday_allowance >= 0 and weekly_grant_allowance >= 0)
);

-- At most one active year. DECISIONS.md: years cannot overlap.
create unique index school_years_single_active
  on school_years ((status)) where status = 'active';

create table quarters (
  id uuid primary key default gen_random_uuid(),
  school_year_id uuid not null references school_years (id) on delete cascade,
  ordinal smallint not null,
  label text not null,
  starts_on date not null,
  ends_on date not null,
  lesson_count smallint not null,
  created_at timestamptz not null default now(),
  constraint quarter_ordinal_range check (ordinal between 1 and 4),
  constraint quarter_dates_ordered check (ends_on > starts_on),
  -- 12 or 13 lessons plus one revision Sunday.
  constraint quarter_lesson_count_range check (lesson_count between 12 and 13),
  unique (school_year_id, ordinal)
);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

create table profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  full_name text not null,
  phone text not null unique,
  email text not null unique,
  gender gender,
  is_always_remote boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint profile_full_name_not_blank check (length(trim(full_name)) > 0),
  constraint profile_phone_not_blank check (length(trim(phone)) > 0)
);

create table profile_roles (
  profile_id uuid not null references profiles (id) on delete cascade,
  role app_role not null,
  granted_at timestamptz not null default now(),
  primary key (profile_id, role)
);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  token_hash text not null unique,
  status invitation_status not null default 'pending',
  expires_at timestamptz not null,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint invitation_claimed_only_when_claimed
    check ((status = 'claimed') = (claimed_at is not null))
);

-- ---------------------------------------------------------------------------
-- Categories and classes
-- ---------------------------------------------------------------------------

create table categories (
  id uuid primary key default gen_random_uuid(),
  code category_code not null unique,
  name text not null,
  display_order smallint not null
);

create table classes (
  id uuid primary key default gen_random_uuid(),
  school_year_id uuid not null references school_years (id) on delete cascade,
  category_id uuid not null references categories (id) on delete restrict,
  name text not null,
  capacity smallint not null default 15,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  constraint class_capacity_positive check (capacity > 0),
  unique (school_year_id, category_id, name)
);

-- One person holds at most one class assignment per school year.
create table class_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  school_year_id uuid not null references school_years (id) on delete cascade,
  position class_position not null,
  created_at timestamptz not null default now(),
  unique (profile_id, school_year_id)
);

create index class_assignments_class_idx on class_assignments (class_id);

-- ---------------------------------------------------------------------------
-- Students
-- ---------------------------------------------------------------------------

create table students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique,
  full_name text not null,
  gender gender not null,
  -- Adults and Youths record day and month only; Children and Teenagers record the full date.
  dob_day smallint,
  dob_month smallint,
  dob_year smallint,
  phone text,
  email text,
  address text,
  occupation text,
  guardian_name text,
  guardian_phone text,
  is_active boolean not null default true,
  converted_from_visitor_id uuid,
  created_at timestamptz not null default now(),
  constraint student_full_name_not_blank check (length(trim(full_name)) > 0),
  constraint student_dob_day_range check (dob_day is null or dob_day between 1 and 31),
  constraint student_dob_month_range check (dob_month is null or dob_month between 1 and 12),
  constraint student_dob_year_range check (dob_year is null or dob_year between 1900 and 2100),
  constraint student_dob_day_month_together
    check ((dob_day is null) = (dob_month is null))
);

create index students_full_name_idx on students (lower(full_name));

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  class_id uuid not null references classes (id) on delete cascade,
  school_year_id uuid not null references school_years (id) on delete cascade,
  started_on date not null default current_date,
  ended_on date,
  end_reason enrollment_end_reason,
  created_at timestamptz not null default now(),
  constraint enrollment_dates_ordered check (ended_on is null or ended_on >= started_on),
  constraint enrollment_end_reason_present check ((ended_on is null) = (end_reason is null))
);

-- A student holds at most one open enrollment per school year.
create unique index enrollments_one_open_per_year
  on enrollments (student_id, school_year_id) where ended_on is null;

create index enrollments_class_idx on enrollments (class_id);

-- ---------------------------------------------------------------------------
-- Sunday sessions and the register
-- ---------------------------------------------------------------------------

create table class_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes (id) on delete cascade,
  quarter_id uuid not null references quarters (id) on delete cascade,
  session_date date not null,
  week_ordinal smallint not null,
  offering_amount numeric(12, 2),
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint class_session_week_ordinal_range check (week_ordinal between 1 and 14),
  constraint class_session_offering_non_negative
    check (offering_amount is null or offering_amount >= 0),
  unique (class_id, session_date)
);

create index class_sessions_quarter_idx on class_sessions (quarter_id);

create table register_entries (
  id uuid primary key default gen_random_uuid(),
  class_session_id uuid not null references class_sessions (id) on delete cascade,
  student_id uuid not null references students (id) on delete cascade,
  attendance attendance_status not null,
  participation_score smallint not null default 0,
  classwork_score smallint not null default 0,
  recorded_by uuid references profiles (id) on delete set null,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint register_participation_range check (participation_score between 0 and 20),
  constraint register_classwork_range check (classwork_score between 0 and 15),
  -- An absent student scores nothing for the session.
  constraint register_absent_scores_zero check (
    attendance <> 'absent' or (participation_score = 0 and classwork_score = 0)
  ),
  unique (class_session_id, student_id)
);

create index register_entries_student_idx on register_entries (student_id);

-- ---------------------------------------------------------------------------
-- Visitors
-- ---------------------------------------------------------------------------

create table visitors (
  id uuid primary key default gen_random_uuid(),
  class_session_id uuid not null references class_sessions (id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  address text,
  gender gender,
  heard_from text,
  invited_by text,
  visit_number smallint not null default 1,
  converted_student_id uuid references students (id) on delete set null,
  recorded_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint visitor_full_name_not_blank check (length(trim(full_name)) > 0),
  constraint visitor_visit_number_positive check (visit_number > 0)
);

create index visitors_session_idx on visitors (class_session_id);
create index visitors_phone_idx on visitors (phone) where phone is not null;

alter table students
  add constraint students_converted_from_visitor_fkey
  foreign key (converted_from_visitor_id) references visitors (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Thursday preparatory class
-- ---------------------------------------------------------------------------

create table prep_sessions (
  id uuid primary key default gen_random_uuid(),
  school_year_id uuid not null references school_years (id) on delete cascade,
  quarter_id uuid references quarters (id) on delete set null,
  session_date date not null unique,
  mode prep_session_mode not null default 'physical',
  duration_minutes smallint,
  livekit_room text,
  created_at timestamptz not null default now(),
  constraint prep_session_duration_positive
    check (duration_minutes is null or duration_minutes > 0)
);

create table pass_requests (
  id uuid primary key default gen_random_uuid(),
  prep_session_id uuid not null references prep_sessions (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  status pass_request_status not null default 'requested',
  -- False when a Super Admin granted an extra pass rather than the worker spending one.
  consumed_allowance boolean not null default true,
  granted_by uuid references profiles (id) on delete set null,
  requested_at timestamptz not null default now(),
  constraint pass_request_grant_has_grantor
    check ((granted_by is null) or consumed_allowance = false),
  unique (prep_session_id, profile_id)
);

create table prep_attendance (
  id uuid primary key default gen_random_uuid(),
  prep_session_id uuid not null references prep_sessions (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  status attendance_status not null,
  minutes_present smallint not null default 0,
  free_thursday_used boolean not null default false,
  source prep_attendance_source not null,
  marked_by uuid references profiles (id) on delete set null,
  recorded_at timestamptz not null default now(),
  constraint prep_attendance_minutes_non_negative check (minutes_present >= 0),
  unique (prep_session_id, profile_id)
);

create table prep_access_tokens (
  id uuid primary key default gen_random_uuid(),
  prep_session_id uuid not null references prep_sessions (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (prep_session_id, profile_id)
);

-- ---------------------------------------------------------------------------
-- Sunday workforce attendance
-- ---------------------------------------------------------------------------

create table sunday_attendance (
  id uuid primary key default gen_random_uuid(),
  school_year_id uuid not null references school_years (id) on delete cascade,
  quarter_id uuid references quarters (id) on delete set null,
  profile_id uuid not null references profiles (id) on delete cascade,
  session_date date not null,
  status attendance_status not null,
  marked_by uuid references profiles (id) on delete set null,
  recorded_at timestamptz not null default now(),
  unique (profile_id, session_date)
);

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------

create table audit_log (
  id bigserial primary key,
  actor_profile_id uuid references profiles (id) on delete set null,
  action audit_action not null,
  entity_table text not null,
  entity_id text not null,
  field_name text,
  old_value text,
  new_value text,
  occurred_at timestamptz not null default now()
);

create index audit_log_entity_idx on audit_log (entity_table, entity_id);
create index audit_log_occurred_at_idx on audit_log (occurred_at desc);

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------

insert into categories (code, name, display_order) values
  ('adults', 'Adults', 1),
  ('youths', 'Youths', 2),
  ('teenagers', 'Teenagers', 3),
  ('children', 'Children', 4);
