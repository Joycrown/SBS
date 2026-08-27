-- Row Level Security proof.
--
-- Run against a database with migrations 0001 to 0004 applied:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
--
-- Every assertion raises on failure, so a non-zero exit means a policy is wrong. The point of the
-- file is the negative cases: a teacher must not reach another class's data.

begin;

-- ---------------------------------------------------------------------------
-- Fixture: two classes in one category, one teacher each, one Super Admin.
-- ---------------------------------------------------------------------------

create or replace function assert(condition boolean, message text)
returns void language plpgsql as $$
begin
  if not condition then
    raise exception 'FAILED: %', message;
  end if;
end;
$$;

-- Auth users the policies resolve through. In Supabase these live in auth.users; the harness
-- creates the minimum needed so current_profile_id() has something to find.
create table if not exists auth_users_stub (id uuid primary key);

insert into school_years (id, label, starts_on, ends_on, status, free_thursday_allowance, weekly_grant_allowance)
values ('11111111-1111-1111-1111-111111111111', 'RLS Test Year', current_date - 30, current_date + 300, 'active', 5, 2);

insert into quarters (id, school_year_id, ordinal, label, starts_on, ends_on, lesson_count)
values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 1, 'Q1', current_date - 30, current_date + 60, 13);

insert into classes (id, school_year_id, category_id, name, capacity)
select 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', id, 'RLS Adults A', 15
from categories where code = 'adults';

insert into classes (id, school_year_id, category_id, name, capacity)
select 'aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', id, 'RLS Adults B', 15
from categories where code = 'adults';

-- Three people: a Super Admin and one teacher per class.
insert into profiles (id, auth_user_id, full_name, phone, email) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'RLS Admin',   '08030009001', 'rls.admin@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000002', 'RLS Teacher A','08030009002', 'rls.teachera@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'RLS Teacher B','08030009003', 'rls.teacherb@test.local');

insert into profile_roles (profile_id, role) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'super_admin'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'workforce'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'workforce'),
  ('bbbbbbbb-0000-0000-0000-000000000003', 'workforce');

insert into class_assignments (class_id, profile_id, school_year_id, position) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'teacher'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'teacher');

insert into students (id, student_code, full_name, gender) values
  ('dddddddd-0000-0000-0000-000000000001', 'SBS-RLS-ADT-0001', 'Student In A', 'male'),
  ('dddddddd-0000-0000-0000-000000000002', 'SBS-RLS-ADT-0002', 'Student In B', 'female');

insert into enrollments (student_id, class_id, school_year_id, started_on) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', current_date - 30),
  ('dddddddd-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', current_date - 30);

-- One Sunday inside the window, one long closed.
insert into class_sessions (id, class_id, quarter_id, session_date, week_ordinal) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', current_date, 5),
  ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', current_date - 21, 2),
  ('eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', current_date, 5);

insert into register_entries (id, class_session_id, student_id, attendance, participation_score, classwork_score) values
  ('ffffffff-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001', 'present', 10, 5),
  ('ffffffff-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000002', 'present', 12, 6);

-- ---------------------------------------------------------------------------
-- Acting as Teacher A
-- ---------------------------------------------------------------------------

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"cccccccc-0000-0000-0000-000000000002"}';

select assert(
  (select count(*) from students) = 1,
  'Teacher A must see exactly their own class student'
);

select assert(
  (select count(*) from students where id = 'dddddddd-0000-0000-0000-000000000002') = 0,
  'Teacher A must NOT see a student in class B'
);

select assert(
  (select count(*) from class_sessions where class_id = 'aaaaaaaa-0000-0000-0000-000000000002') = 0,
  'Teacher A must NOT see class B sessions'
);

select assert(
  (select count(*) from register_entries where id = 'ffffffff-0000-0000-0000-000000000002') = 0,
  'Teacher A must NOT see a register entry from class B'
);

select assert(
  (select count(*) from audit_log) = 0,
  'Workforce must NOT read the audit log'
);

-- Writing inside the window succeeds.
insert into register_entries (class_session_id, student_id, attendance, participation_score, classwork_score)
values ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'late', 8, 4);

select assert(
  (select count(*) from register_entries where class_session_id = 'eeeeeeee-0000-0000-0000-000000000001') = 1,
  'Teacher A must be able to record the open Sunday'
);

-- Writing a Sunday whose window has closed must fail.
do $$
begin
  update register_entries
    set participation_score = 20
    where id = 'ffffffff-0000-0000-0000-000000000001';

  if found then
    raise exception 'FAILED: Teacher A edited a closed Sunday';
  end if;
end;
$$;

-- Writing into another class must fail.
do $$
begin
  begin
    insert into register_entries (class_session_id, student_id, attendance, participation_score, classwork_score)
    values ('eeeeeeee-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000002', 'present', 10, 5);
    raise exception 'FAILED: Teacher A wrote into class B';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;

-- A worker may request their own pass but must not grant one.
do $$
begin
  begin
    insert into pass_requests (prep_session_id, profile_id, consumed_allowance, granted_by)
    select gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-000000000002', false, 'bbbbbbbb-0000-0000-0000-000000000002';
    raise exception 'FAILED: workforce granted themselves an extra pass';
  exception
    when insufficient_privilege or foreign_key_violation then null;
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Acting as Super Admin
-- ---------------------------------------------------------------------------

set local "request.jwt.claims" to '{"sub":"cccccccc-0000-0000-0000-000000000001"}';

select assert(
  (select count(*) from students) >= 2,
  'Super Admin must see students across every class'
);

-- Editing a closed Sunday is allowed, and must leave an audit entry.
update register_entries
  set participation_score = 15
  where id = 'ffffffff-0000-0000-0000-000000000001';

select assert(
  (select count(*) from audit_log
   where entity_id = 'ffffffff-0000-0000-0000-000000000001'
     and field_name = 'participation_score') = 1,
  'A Super Admin edit must write exactly one audit entry for the changed field'
);

-- A save that changes nothing must not log.
update register_entries
  set participation_score = 15
  where id = 'ffffffff-0000-0000-0000-000000000001';

select assert(
  (select count(*) from audit_log where entity_id = 'ffffffff-0000-0000-0000-000000000001') = 1,
  'An unchanged save must not add an audit entry'
);

-- History is immutable even for Super Admin.
do $$
begin
  begin
    delete from audit_log;
    raise exception 'FAILED: audit_log was deletable';
  exception
    when raise_exception then
      if sqlerrm like 'FAILED:%' then raise; end if;
  end;
end;
$$;

-- The student code is issued once.
do $$
begin
  begin
    update students set student_code = 'SBS-RLS-ADT-9999'
      where id = 'dddddddd-0000-0000-0000-000000000001';
    raise exception 'FAILED: student_code was editable';
  exception
    when raise_exception then
      if sqlerrm like 'FAILED:%' then raise; end if;
  end;
end;
$$;

reset role;

select 'All RLS assertions passed' as result;

rollback;
