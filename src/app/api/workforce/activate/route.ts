import { serviceClient } from '@/lib/supabase/clients';
import { surnamePassword } from '@/lib/domain/credentials';

/**
 * Gives newly created workers a sign-in immediately, with their surname as the password.
 *
 * Creating a worker only writes a `profiles` row; the auth user has always been created later, by
 * the claim route, once they followed an emailed link. That leaves an account that exists but cannot
 * be signed into until the letter arrives and is acted on. This closes that gap so an administrator
 * can create someone and tell them their password on the spot.
 *
 * Requires the service key, so it cannot live in the browser: creating an auth user is an admin
 * operation, and the key must never reach a client bundle.
 *
 * Deliberately idempotent and forgiving. It is called after a create or an import has already
 * succeeded, so a failure here must not undo that work — the worker simply keeps the invitation
 * route as their way in, which still functions.
 */
export async function POST(request: Request): Promise<Response> {
  let body: { profileIds?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read.' }, { status: 400 });
  }

  const profileIds = Array.isArray(body.profileIds)
    ? body.profileIds.filter((value): value is string => typeof value === 'string')
    : [];

  if (profileIds.length === 0) return Response.json({ activated: 0, skipped: [] });

  const client = serviceClient();

  /*
   * Only a Super Admin may do this. Checked against the caller's own session rather than trusted
   * from the request, because the service client below bypasses RLS entirely — without this check
   * the endpoint would let anyone mint an account with a guessable password.
   */
  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (token === '') return Response.json({ error: 'Not permitted.' }, { status: 401 });

  const { data: caller } = await client.auth.getUser(token);
  if (caller.user === null) return Response.json({ error: 'Not permitted.' }, { status: 401 });

  const callerProfile = await client
    .from('profiles')
    .select('id, profile_roles!inner(role)')
    .eq('auth_user_id', caller.user.id)
    .eq('profile_roles.role', 'super_admin')
    .maybeSingle();

  if (callerProfile.error !== null || callerProfile.data === null) {
    return Response.json({ error: 'Not permitted.' }, { status: 403 });
  }

  const { data: profiles, error } = await client
    .from('profiles')
    .select('id, full_name, surname, email, auth_user_id')
    .in('id', profileIds);

  if (error !== null || profiles === null) {
    return Response.json({ error: 'Could not load those workers.' }, { status: 500 });
  }

  let activated = 0;
  const skipped: Array<{ fullName: string; reason: string }> = [];

  for (const profile of profiles) {
    // Already has a sign-in: leave it alone. Resetting a password someone is using would lock them
    // out of an account they had already claimed.
    if (profile.auth_user_id !== null) {
      skipped.push({ fullName: profile.full_name, reason: 'already has a sign-in' });
      continue;
    }

    const password = surnamePassword(profile.surname);
    if (password === null) {
      skipped.push({
        fullName: profile.full_name,
        reason: 'no surname recorded — they need the emailed invitation',
      });
      continue;
    }

    const created = await client.auth.admin.createUser({
      email: profile.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: profile.full_name },
    });

    if (created.error !== null || created.data.user === null) {
      skipped.push({ fullName: profile.full_name, reason: 'could not be created' });
      continue;
    }

    const linked = await client
      .from('profiles')
      .update({ auth_user_id: created.data.user.id })
      .eq('id', profile.id);

    if (linked.error !== null) {
      // An auth user with no profile blocks a later claim, so undo it rather than leave it orphaned.
      await client.auth.admin.deleteUser(created.data.user.id);
      skipped.push({ fullName: profile.full_name, reason: 'could not be linked' });
      continue;
    }

    activated += 1;
  }

  return Response.json({ activated, skipped });
}
