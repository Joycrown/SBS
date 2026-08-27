-- Attending prep online is no longer a request that waits for approval.
--
-- Every workforce member owns a set number of online Thursdays for the year and takes one when they
-- need it. Once those are spent, only a Super Admin can open another Thursday for them, and each
-- administrator may do that twice a week.
--
-- The table keeps its name: the rows are the same rows, and renaming it would rewrite every policy
-- and index for no behavioural gain.

-- 'requested' no longer describes anything — a worker's own claim is granted the moment it is made.
-- Existing rows are mapped rather than dropped so no history is lost.
update pass_requests set status = 'granted' where status = 'requested';

comment on table pass_requests is
  'One row per worker per Thursday they attend online. consumed_allowance true means they spent one '
  'of their own; false means a Super Admin opened it for them.';

comment on column pass_requests.granted_by is
  'The Super Admin who opened this Thursday, or null when the worker used one of their own.';

comment on column school_years.free_thursday_allowance is
  'Online Thursdays each workforce member owns for the year, taken without approval.';

comment on column school_years.weekly_grant_allowance is
  'Grants each Super Admin may issue per Thursday, not a school-wide total.';

-- ---------------------------------------------------------------------------
-- The per-admin weekly cap, enforced where it cannot be bypassed.
--
-- Checked in a trigger rather than a constraint because it counts sibling rows, which a check
-- constraint cannot see. The repository checks it too, for a message worth reading; this is what
-- makes it true.
-- ---------------------------------------------------------------------------

create or replace function enforce_grant_allowance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowance smallint;
  already integer;
begin
  -- A worker spending their own allowance is not a grant and is not capped here.
  if new.granted_by is null then
    return new;
  end if;

  select y.weekly_grant_allowance
    into allowance
    from prep_sessions s
    join school_years y on y.id = s.school_year_id
   where s.id = new.prep_session_id;

  if allowance is null then
    raise exception 'That prep session could not be found.';
  end if;

  select count(*)
    into already
    from pass_requests
   where prep_session_id = new.prep_session_id
     and granted_by = new.granted_by
     and id <> new.id;

  if already >= allowance then
    raise exception 'You have granted your % for this Thursday.', allowance
      using errcode = 'check_violation', constraint = 'pass_request_admin_weekly_limit';
  end if;

  return new;
end;
$$;

drop trigger if exists pass_requests_grant_allowance on pass_requests;
create trigger pass_requests_grant_allowance
  before insert or update on pass_requests
  for each row
  execute function enforce_grant_allowance();

-- ---------------------------------------------------------------------------
-- A worker takes their own without approval, so the insert policy no longer implies a request.
-- Unchanged in substance: they may only ever write a row for themselves, spending their own
-- allowance, and may never record one as granted.
-- ---------------------------------------------------------------------------

drop policy if exists pass_requests_self_insert on pass_requests;
create policy pass_requests_self_claim on pass_requests
  for insert to authenticated
  with check (
    profile_id = current_profile_id()
    and consumed_allowance = true
    and granted_by is null
  );

-- Releasing a claim is theirs to do; a Super Admin's grant is not theirs to remove.
drop policy if exists pass_requests_self_delete on pass_requests;
create policy pass_requests_self_delete on pass_requests
  for delete to authenticated
  using (profile_id = current_profile_id() and granted_by is null);
