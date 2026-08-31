-- The surname a worker was recorded under, which is their starting password.
--
-- Stored rather than derived. Deriving it meant taking the last word of the full name, which assumes
-- given-name-first — and names here are as often written surname-first, so "Ayoade Olaniyan" and
-- "Olaniyan Ayoade" produced opposite passwords with no way to tell which was correct. The person
-- entering the name knows; the app does not.
--
-- Nullable, because every existing profile predates the column and because a worker who claims their
-- account by invitation never needs one.

alter table profiles
  add column if not exists surname text;

comment on column profiles.surname is
  'The surname as recorded, used as the starting password when an account is activated without an invitation. Null for profiles created before this existed, or claimed by invitation.';

-- Blank is not a surname: it would be accepted and then rejected as a password, which reads as the
-- activation having failed rather than as the field being empty.
alter table profiles
  drop constraint if exists profile_surname_not_blank;

alter table profiles
  add constraint profile_surname_not_blank
  check (surname is null or length(trim(surname)) > 0);

/*
 * Backfilled with the last word, which is the rule that was in force when these rows were created.
 *
 * Not a correction — some of these are the given name rather than the surname. It preserves the
 * behaviour those profiles already had instead of leaving them with no password at all, and any that
 * are wrong can be edited. Only rows that have not yet claimed an account are touched: a worker who
 * already signed in has a password of their own, and this column must not imply otherwise.
 */
update profiles
set surname = regexp_replace(trim(full_name), '^.*\s', '')
where surname is null
  and auth_user_id is null
  and trim(full_name) like '% %';
