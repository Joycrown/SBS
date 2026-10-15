-- Classes carry from one school year into the next until they are archived.
--
-- A class is still one row per school year: its Sundays, enrolments and workforce all belong to a
-- year, and last year's row stays exactly as it was recorded. What is new is the link between the
-- years. Activating a year copies every class that is not archived into it, and each copy points
-- back at the class it came from, so a class can be followed across years even after a rename.
--
-- Archiving is how a class stops. An archived class keeps every record it has, is not carried into
-- the next year, and can be unarchived by the Super Admin. Three rules make it safe:
--
--   * It cannot be archived while students are enrolled in it. They are moved first, so nobody is
--     left on a register that can no longer be marked.
--   * Nobody can be enrolled in it or assigned to it while it is archived.
--   * Workforce still assigned to it lose access to it. Their screens show the class as archived
--     until they are reassigned or it is unarchived.

-- ---------------------------------------------------------------------------
-- The link between years
-- ---------------------------------------------------------------------------

alter table classes
  add column if not exists carried_from_class_id uuid references classes (id) on delete set null;

comment on column classes.carried_from_class_id is
  'The class in the previous school year this one was carried over from. Null for a class opened '
  'fresh. Followed backwards and forwards to show one class across every year it ran.';

-- A class carries into the following year once. Without this a repeated activation, or a carry-over
-- retried after a failure, could give one class two successors and split its history.
create unique index if not exists classes_carried_from_unique
  on classes (carried_from_class_id) where carried_from_class_id is not null;

-- ---------------------------------------------------------------------------
-- Archived classes grant nothing
--
-- Every class-scoped policy reads this function, so excluding archived classes here closes the
-- class's register, roster, visitors and offering to its workforce in one place. Their assignment
-- itself is untouched and still readable, which is how their screens know to show the class as
-- archived rather than as missing.
-- ---------------------------------------------------------------------------

create or replace function my_class_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select ca.class_id
  from class_assignments ca
    join school_years sy on sy.id = ca.school_year_id
    join classes c on c.id = ca.class_id
  where ca.profile_id = current_profile_id()
    and sy.status = 'active'
    and not c.is_archived;
$$;

-- ---------------------------------------------------------------------------
-- Not while students are enrolled
-- ---------------------------------------------------------------------------

create or replace function refuse_archiving_occupied_class()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  enrolled integer;
begin
  if new.is_archived and not old.is_archived then
    select count(*) into enrolled
      from enrollments
     where class_id = new.id
       and ended_on is null;

    if enrolled > 0 then
      raise exception 'Move the % % in % to another class before archiving it.',
        enrolled, case when enrolled = 1 then 'student' else 'students' end, new.name;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists classes_refuse_archiving_occupied on classes;
create trigger classes_refuse_archiving_occupied
  before update of is_archived on classes
  for each row
  execute function refuse_archiving_occupied_class();

-- ---------------------------------------------------------------------------
-- Nobody joins an archived class
--
-- Enforced here as well as by leaving archived classes off every pick list: a stale tab, the
-- workforce import or the reshuffle could all name one, and the screens are not the only writers.
-- ---------------------------------------------------------------------------

create or replace function refuse_archived_class_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  archived_name text;
begin
  select name into archived_name from classes where id = new.class_id and is_archived;

  if archived_name is not null then
    raise exception '% is archived, so nobody can be assigned to it. Unarchive it first, or choose another class.',
      archived_name;
  end if;

  return new;
end;
$$;

drop trigger if exists class_assignments_refuse_archived on class_assignments;
create trigger class_assignments_refuse_archived
  before insert or update of class_id on class_assignments
  for each row
  execute function refuse_archived_class_assignment();

-- Only an enrolment that is, or becomes, open is checked. Ending one is always allowed, which is
-- how students are moved out before the class is archived, and how the year closes.
create or replace function refuse_archived_class_enrolment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  archived_name text;
begin
  if new.ended_on is null
     and (tg_op = 'INSERT' or new.class_id is distinct from old.class_id or old.ended_on is not null)
  then
    select name into archived_name from classes where id = new.class_id and is_archived;

    if archived_name is not null then
      raise exception '% is archived, so nobody can be enrolled in it. Unarchive it first, or choose another class.',
        archived_name;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists enrollments_refuse_archived on enrollments;
create trigger enrollments_refuse_archived
  before insert or update on enrollments
  for each row
  execute function refuse_archived_class_enrolment();
