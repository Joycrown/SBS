-- Warns about a phone or email already on record before a duplicate person is created.
--
-- Deliberately not a unique constraint. Siblings share a guardian's number, and a married couple in
-- Adults may share an address, so a repeat is a question worth asking rather than an error. The
-- decision stays with whoever is entering the record.
--
-- SECURITY DEFINER because a teacher only sees their own class under RLS: a plain query would miss
-- a match in Adults B and report "no duplicates" when there is one, which is worse than not asking.
-- The function is careful to return only what a warning needs — a name and a class, never contact
-- details or anything else about a person the caller cannot otherwise see.

create or replace function find_contact_matches(
  p_phone text default null,
  p_email text default null,
  p_exclude_student uuid default null,
  p_exclude_visitor uuid default null
)
  returns table (kind text, id uuid, full_name text, field text, class_name text)
  language sql
  stable
  security definer
  set search_path to 'public'
as $$
  -- Blank is not a match: most students have neither detail recorded.
  with needle as (
    select nullif(trim(coalesce(p_phone, '')), '') as phone,
           lower(nullif(trim(coalesce(p_email, '')), '')) as email
  )
  select 'student', s.id, s.full_name,
         case when s.phone = n.phone then 'phone' else 'email' end,
         c.name
  from students s
  cross join needle n
  left join enrollments e on e.student_id = s.id and e.ended_on is null
  left join classes c on c.id = e.class_id
  where s.is_active
    and (p_exclude_student is null or s.id <> p_exclude_student)
    and ((n.phone is not null and s.phone = n.phone)
      or (n.email is not null and lower(s.email) = n.email))

  union all

  select 'visitor', v.id, v.full_name,
         case when v.phone = n.phone then 'phone' else 'email' end,
         c.name
  from visitors v
  cross join needle n
  left join classes c on c.id = v.class_id
  -- A visitor already converted is represented by their student row, so listing both would report
  -- the same person twice.
  where v.converted_student_id is null
    and (p_exclude_visitor is null or v.id <> p_exclude_visitor)
    and ((n.phone is not null and v.phone = n.phone)
      or (n.email is not null and lower(v.email) = n.email));
$$;

comment on function find_contact_matches(text, text, uuid, uuid) is
  'Students and visitors already holding a phone or email, across every class. Powers the duplicate '
  'warning when adding someone; returns a name and class only, never contact details.';

revoke all on function find_contact_matches(text, text, uuid, uuid) from public;
grant execute on function find_contact_matches(text, text, uuid, uuid) to authenticated;
