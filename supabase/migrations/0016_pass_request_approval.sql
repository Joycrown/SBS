-- Requests are asked for by the worker and approved by a Super Admin.
--
-- The insert policy previously constrained who and what a worker could insert, but not the status.
-- A worker could therefore insert `status = 'granted'` and approve their own Thursday, which made
-- the approval step decorative — the room only checks that an approved row exists.

drop policy if exists pass_requests_self_insert on pass_requests;

create policy pass_requests_self_insert on pass_requests
  for insert to authenticated
  with check (
    profile_id = current_profile_id()
    and status = 'requested'
    and consumed_allowance = true
    and granted_by is null
  );

/*
 * Withdrawing a request.
 *
 * Only their own, and only while it is still pending: an approved pass has been decided by someone
 * else and is not theirs to remove, and deleting one after attending would erase the record of why
 * they were in the room.
 */
drop policy if exists pass_requests_self_delete on pass_requests;

create policy pass_requests_self_delete on pass_requests
  for delete to authenticated
  using (
    profile_id = current_profile_id()
    and status = 'requested'
    and not exists (
      select 1 from prep_attendance pa
      where pa.prep_session_id = pass_requests.prep_session_id
        and pa.profile_id = pass_requests.profile_id
    )
  );

-- A worker may not change a row once it exists. Approval is a Super Admin's act, covered by
-- pass_requests_admin_write; without this a worker could update their own row to 'granted'.
drop policy if exists pass_requests_self_update on pass_requests;

/*
 * The per-administrator cap, restated for approvals.
 *
 * 0007 enforced this on insert, when a grant was created directly. An approval is now an update of
 * an existing request, so the trigger has to fire on both — otherwise the cap is silently unenforced
 * on the only path that still creates extras.
 */
create or replace function enforce_grant_allowance()
returns trigger
language plpgsql
as $$
declare
  allowance integer;
  already integer;
begin
  -- Only extras are rationed: a pass the worker owns costs the school nothing.
  if new.granted_by is null or new.consumed_allowance then
    return new;
  end if;

  select sy.weekly_grant_allowance into allowance
  from prep_sessions ps
  join school_years sy on sy.id = ps.school_year_id
  where ps.id = new.prep_session_id;

  if allowance is null then
    return new;
  end if;

  select count(*) into already
  from pass_requests pr
  where pr.prep_session_id = new.prep_session_id
    and pr.granted_by = new.granted_by
    and pr.consumed_allowance = false
    and pr.id <> new.id;

  if already >= allowance then
    raise exception
      'That administrator has already opened % extra Thursdays for this session', allowance
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists pass_requests_grant_allowance on pass_requests;

create trigger pass_requests_grant_allowance
  before insert or update on pass_requests
  for each row
  execute function enforce_grant_allowance();
