-- An invitation now counts as claimed once its worker has signed in.
--
-- Accounts used to be claimed through an emailed link, which set the invitation's status. That flow
-- is gone: a worker's sign-in is created up front with their surname as the password, so nothing
-- marked an invitation claimed any more, and every one sat at "pending" until it read as expired.
-- The invitations list could not tell the people who need a resend from the people already in.
--
-- From now on the sign-in route marks it on first sign-in. This catches up everyone who has signed
-- in already, from the time Supabase Auth recorded for them.

update invitations i
set
  status = 'claimed',
  -- claimed_at is required with the claimed status (invitation_claimed_only_when_claimed).
  claimed_at = coalesce(i.claimed_at, u.last_sign_in_at)
from profiles p
join auth.users u on u.id = p.auth_user_id
where i.profile_id = p.id
  and u.last_sign_in_at is not null
  and i.status <> 'claimed';
