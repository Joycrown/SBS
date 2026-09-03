-- Refuses a second student record for a name already enrolled somewhere.
--
-- A teacher only sees their own class, so nothing stopped one adding "Ayoade Olaniyan" to Adults A
-- while that person was already enrolled in Youths A. The result is two student rows for one person,
-- two registers and an attendance history split between them — invisible from either class.
--
-- Blocking rather than warning is deliberate, and it has a cost: two children genuinely called
-- Blessing Okonkwo cannot both be added, and a teacher who meets that will need a Super Admin. The
-- refusal names them for that reason.
--
-- Unlike phone and email, which stay a warning: siblings share a guardian's number, so a repeat
-- there is a question. A repeated *name* among currently enrolled students is not.

/*
 * Whether a name is already held by an enrolled student.
 *
 * SECURITY DEFINER for the same reason `find_contact_matches` is: under RLS a teacher sees only
 * their own class, so a plain query would answer "no" for a student sitting in Adults B. It returns
 * a boolean and a class name — never contact details or anything else about someone the caller
 * cannot otherwise see.
 *
 * Internal whitespace is collapsed, not just trimmed. `lower(trim(...))` alone let "ayoade
 * olaniyan" with two spaces through, which made the whole check avoidable by typing one extra
 * space — found by testing it rather than by reading it.
 *
 * That costs the `students_full_name_idx` lookup, since the expression no longer matches the index.
 * Acceptable: the table is small, and a correct scan beats a fast answer that is wrong.
 */
create or replace function enrolled_name_match(
  p_full_name text,
  p_exclude_student uuid default null
)
  returns table (student_id uuid, full_name text, class_name text)
  language sql
  stable
  security definer
  set search_path to 'public'
as $$
  select s.id, s.full_name, c.name
  from students s
  join enrollments e on e.student_id = s.id and e.ended_on is null
  join classes c on c.id = e.class_id
  join school_years sy on sy.id = e.school_year_id and sy.status = 'active'
  where s.is_active
    and regexp_replace(lower(trim(s.full_name)), '\s+', ' ', 'g')
      = regexp_replace(lower(trim(p_full_name)), '\s+', ' ', 'g')
    and (p_exclude_student is null or s.id <> p_exclude_student)
  limit 1;
$$;

comment on function enrolled_name_match(text, uuid) is
  'The enrolled student holding this name in the active year, if any. Powers the refusal when a '
  'teacher would create a second record for someone already in another class.';

revoke all on function enrolled_name_match(text, uuid) from public;
grant execute on function enrolled_name_match(text, uuid) to authenticated;

/*
 * Enforced by trigger, not only by the screen.
 *
 * The screen check is what explains the problem to a teacher; this is what makes it true. A client
 * that skipped the check — a stale tab, a retry, anything writing directly — would otherwise create
 * exactly the duplicate this exists to prevent.
 *
 * Only on insert. An update that renames a student is a correction made by a Super Admin who can see
 * every class, and blocking it would make a genuine rename impossible.
 */
create or replace function refuse_duplicate_enrolled_name()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  existing record;
begin
  select * into existing from enrolled_name_match(new.full_name, new.id);

  if existing.student_id is not null then
    raise exception
      'A student named % is already enrolled in %. If this is the same person, ask the Super Admin to move them rather than adding them again.',
      existing.full_name, existing.class_name
      using errcode = 'unique_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists students_refuse_duplicate_name on students;

create trigger students_refuse_duplicate_name
  before insert on students
  for each row
  execute function refuse_duplicate_enrolled_name();
