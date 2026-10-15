import { serviceClient } from '@/lib/supabase/clients';

/**
 * Corrects a worker's email address, for an invitation that went to the wrong place.
 *
 * Two records hold the address and both have to change together. Sign-in finds the profile by phone
 * and then signs in with the profile's email, so a profile corrected without its auth user — or the
 * reverse — would lock the worker out of an account that was working. The auth user can only be
 * changed with the service key, which is why this is a route rather than a repository call.
 *
 * Super Admin only, checked against the caller's own session: the service client below bypasses
 * RLS, so without the check this would let anyone redirect someone else's account.
 */
export async function POST(request: Request): Promise<Response> {
  let body: { profileId?: unknown; email?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read.' }, { status: 400 });
  }

  const profileId = typeof body.profileId === 'string' ? body.profileId : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';

  if (profileId === '') return Response.json({ error: 'No one was named.' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: `"${email}" is not a valid email address.` }, { status: 400 });
  }

  const client = serviceClient();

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
    return Response.json({ error: 'Only a Super Admin may change an email address.' }, { status: 403 });
  }

  const [target, everyone] = await Promise.all([
    client
      .from('profiles')
      .select('id, email, auth_user_id')
      .eq('id', profileId)
      .maybeSingle(),
    // Every address, compared lowercase here: PostgREST cannot lower() a column, and `ilike` would
    // read the underscore common in addresses as a wildcard.
    client.from('profiles').select('id, email'),
  ]);

  if (target.error !== null || target.data === null) {
    return Response.json({ error: 'That worker could not be found.' }, { status: 404 });
  }
  if (everyone.error !== null) {
    return Response.json({ error: 'Could not check that address.' }, { status: 500 });
  }

  const previous = target.data.email;
  // Nothing to change. A difference in capitals alone still goes through, as a correction.
  if (previous === email) return Response.json({ email });

  // The invitation goes to this address, so two people cannot share one — the same rule an import
  // enforces.
  const takenBy = everyone.data.find(
    (row) => row.id !== profileId && row.email.toLowerCase() === email.toLowerCase(),
  );
  if (takenBy !== undefined) {
    return Response.json(
      { error: 'Someone else on the workforce already uses that email address.' },
      { status: 409 },
    );
  }

  const authUserId = target.data.auth_user_id;

  // The sign-in first: it is the one that can refuse — another account may hold the address — and
  // refusing before the profile changes leaves nothing to undo.
  if (authUserId !== null) {
    const moved = await client.auth.admin.updateUserById(authUserId, {
      email,
      email_confirm: true,
    });
    if (moved.error !== null) {
      return Response.json(
        { error: 'That address could not be given to their sign-in. It may belong to another account.' },
        { status: 409 },
      );
    }
  }

  const saved = await client.from('profiles').update({ email }).eq('id', profileId);

  if (saved.error !== null) {
    // Put the sign-in back, or phone sign-in would look up the old address and fail.
    if (authUserId !== null) {
      await client.auth.admin.updateUserById(authUserId, { email: previous, email_confirm: true });
    }
    return Response.json({ error: 'The email address could not be saved.' }, { status: 500 });
  }

  return Response.json({ email });
}
