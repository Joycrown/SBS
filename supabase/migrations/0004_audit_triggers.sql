-- Audit logging as a database trigger rather than application code.
--
-- Scores decide prizes and Super Admin may edit any Sunday, so the log has to be complete. A
-- trigger fires whichever route performs the update, including a direct SQL correction.

create or replace function log_field_change(
  p_table text,
  p_entity_id text,
  p_field text,
  p_old text,
  p_new text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Unchanged fields are not worth a row.
  if p_old is not distinct from p_new then
    return;
  end if;

  insert into audit_log (actor_profile_id, action, entity_table, entity_id, field_name, old_value, new_value)
  values (current_profile_id(), 'update', p_table, p_entity_id, p_field, p_old, p_new);
end;
$$;

create or replace function audit_register_entry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform log_field_change(
    'register_entries', old.id::text, 'attendance',
    old.attendance::text, new.attendance::text
  );
  perform log_field_change(
    'register_entries', old.id::text, 'participation_score',
    old.participation_score::text, new.participation_score::text
  );
  perform log_field_change(
    'register_entries', old.id::text, 'classwork_score',
    old.classwork_score::text, new.classwork_score::text
  );

  return new;
end;
$$;

create trigger register_entries_audit
  after update on register_entries
  for each row
  execute function audit_register_entry();

create or replace function audit_class_session()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform log_field_change(
    'class_sessions', old.id::text, 'offering_amount',
    old.offering_amount::text, new.offering_amount::text
  );

  return new;
end;
$$;

create trigger class_sessions_audit
  after update on class_sessions
  for each row
  execute function audit_class_session();

create or replace function audit_student()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform log_field_change('students', old.id::text, 'full_name', old.full_name, new.full_name);
  perform log_field_change('students', old.id::text, 'gender', old.gender::text, new.gender::text);
  perform log_field_change('students', old.id::text, 'phone', old.phone, new.phone);
  perform log_field_change('students', old.id::text, 'email', old.email, new.email);
  perform log_field_change('students', old.id::text, 'guardian_phone', old.guardian_phone, new.guardian_phone);

  return new;
end;
$$;

create trigger students_audit
  after update on students
  for each row
  execute function audit_student();

-- The student code is issued once at enrolment and must never change.
create or replace function reject_student_code_change()
returns trigger
language plpgsql
as $$
begin
  if new.student_code <> old.student_code then
    raise exception 'student_code is immutable once issued';
  end if;

  return new;
end;
$$;

create trigger students_code_immutable
  before update on students
  for each row
  execute function reject_student_code_change();

-- Nobody edits or deletes history, not even Super Admin.
create or replace function reject_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_log entries cannot be changed or removed';
end;
$$;

create trigger audit_log_immutable
  before update or delete on audit_log
  for each row
  execute function reject_audit_mutation();
