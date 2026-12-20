-- ---------------------------------------------------------------------------
-- Anyone may correct their own name, and nothing else on their profile.
--
-- `profiles_self_update` (0003) has always let a signed-in worker update their own row, with no
-- limit on which columns. Nothing in the app used it, so the gap was never visible. Now that the
-- Account screen lets a worker fix their own name, it is a path the app takes, and as written it
-- would let anyone mark themselves always-remote — skipping the free-Thursday allowance — or
-- deactivate themselves, through the same request.
--
-- So a self-update may change the name and surname only. A Super Admin, who edits anyone's profile
-- through `profiles_admin_write`, is not held to it.
--
-- Checked only for the `authenticated` role, which is how a request from the app arrives. The
-- service-role routes (sign-in linking, email changes) and SECURITY DEFINER functions run as other
-- roles and are unaffected.
-- ---------------------------------------------------------------------------

create or replace function refuse_self_profile_changes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user <> 'authenticated' or (select is_super_admin()) then
    return new;
  end if;

  -- The whole row less the two names, so a column added later is guarded without editing this.
  if (to_jsonb(new) - 'full_name' - 'surname') is distinct from
     (to_jsonb(old) - 'full_name' - 'surname') then
    raise exception 'You can change your own name here. Ask the administrator to change anything else.'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

comment on function refuse_self_profile_changes() is
  'Holds a worker editing their own profile to the name and surname columns.';

drop trigger if exists profiles_self_edit_names_only on profiles;

create trigger profiles_self_edit_names_only
  before update on profiles
  for each row
  execute function refuse_self_profile_changes();
