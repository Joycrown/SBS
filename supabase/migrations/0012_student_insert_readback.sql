-- Adding a student failed with "You do not have permission to make that change".
--
-- Creating a student is two statements: insert the student, then open their enrolment. The insert
-- asks for the new row back, and `students_read` only shows a teacher students already enrolled in
-- their class — which this one is not, for the moment between the two statements. So the CHECK on
-- the insert passed and the read-back was refused, and PostgREST reported the whole thing as a
-- permission failure.
--
-- Verified before writing this: as the assigned teacher, `insert ... returning` was refused while
-- the same insert without `returning` succeeded.
--
-- Fixed by letting the workforce read a student nobody has enrolled yet — the row they created
-- seconds ago — and only until the enrolment lands.
--
-- "Not enrolled" has to be answered outside RLS. A policy on `students` that queries `enrollments`
-- reads it through `enrollments_read`, which hides other classes' rows: a student enrolled in
-- Adults A looks unenrolled to the Youths A teacher, and the clause would show them the whole
-- school. A SECURITY DEFINER function sees every enrolment and answers truthfully.
--
-- Caught by testing the policy against a student enrolled elsewhere before applying it. The naive
-- version leaked that student to a teacher who does not teach them.

create or replace function has_open_enrollment(p_student_id uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path to 'public'
as $$
  select exists (
    select 1 from enrollments e
    where e.student_id = p_student_id and e.ended_on is null
  );
$$;

comment on function has_open_enrollment(uuid) is
  'Whether a student is enrolled anywhere right now, ignoring RLS. Used by students_read to tell a '
  'brand-new row apart from one enrolled in a class the reader cannot see.';

drop policy students_read on students;

create policy students_read on students
  for select to authenticated
  using (
    is_super_admin()
    or exists (
      select 1 from enrollments e
      where e.student_id = students.id
        and e.ended_on is null
        and e.class_id in (select my_class_ids())
    )
    -- Newly inserted and not yet enrolled anywhere. Visible only to someone who teaches a class,
    -- and only for the moment between the two statements that create a student.
    or (
      exists (select 1 from my_class_ids())
      and not has_open_enrollment(students.id)
    )
  );
