-- ---------------------------------------------------------------------------
-- The database issues the number in a student code.
--
-- Adding a student failed with "That student code is already in use", naming a code that belonged
-- to someone else entirely. The app chose the next code by reading the highest one in the
-- category, but read it as the signed-in teacher, and `students_read` shows a teacher only the
-- students in their own class. So a teacher in Adult C, unable to see Adult F's eight students,
-- was offered SBS-2026-ADT-0001 — Adult F's first student — and the unique constraint refused it.
-- Only the first class in each category to enrol anyone could add students at all.
--
-- Fixed here rather than in the app so it takes effect without a deploy: the app still proposes a
-- code, and this trigger keeps its prefix (year and category) and replaces the number with the
-- next one across every student, which a SECURITY DEFINER function can see.
--
-- The advisory lock makes two enrolments in the same category at the same moment take turns. It
-- is held until the insert commits, so the second one reads the first one's code before choosing.
--
-- Codes outside the issued pattern (test fixtures) are kept as given.
-- ---------------------------------------------------------------------------

create or replace function take_next_student_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_next integer;
begin
  v_prefix := substring(new.student_code from '^(SBS-[0-9]{4}-[A-Z]+-)[0-9]+$');
  if v_prefix is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('student_code:' || v_prefix));

  select coalesce(max(substring(s.student_code from length(v_prefix) + 1)::integer), 0) + 1
    into v_next
    from students s
   where s.student_code ~ ('^' || v_prefix || '[0-9]+$');

  -- Four digits as the app writes them, without lpad cutting a fifth digit off past 9999.
  new.student_code := v_prefix || lpad(v_next::text, greatest(4, length(v_next::text)), '0');
  return new;
end;
$$;

comment on function take_next_student_code() is
  'Gives a new student the next number in their year and category, counting every student rather '
  'than only those the person adding them can see.';

-- Named to run after students_refuse_duplicate_name (BEFORE triggers fire alphabetically), so a
-- refused duplicate never waits on the lock.
drop trigger if exists students_take_next_code on students;

create trigger students_take_next_code
  before insert on students
  for each row
  execute function take_next_student_code();
