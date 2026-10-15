import { cookies } from 'next/headers';
import { serverClient, serviceClient } from '@/lib/supabase/clients';
import { isValidPhone, normalisePhone } from '@/lib/domain/credentials';
import { getSessionUser } from '@/lib/data/supabase/core';
import { landingHref } from '@/lib/domain/navigation';

/**
 * Workers sign in with phone and password, but Supabase Auth is email-based. This route resolves
 * the phone to the account's email server-side, then performs the password sign-in.
 *
 * The response never distinguishes "no such phone" from "wrong password": both return the same
 * message, so the endpoint cannot be used to discover who has an account.
 *
 * It returns the landing path too. The roles are already loaded here, so computing the destination
 * server-side saves the client a round trip and keeps the client from ever deciding what a role
 * may reach.
 */
export async function POST(request: Request): Promise<Response> {
  const failure = Response.json(
    { error: 'That phone number and password do not match' },
    { status: 401 },
  );

  let body: { phone?: unknown; password?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read. Reload the page and try again.' }, { status: 400 });
  }

  const phone = typeof body.phone === 'string' ? body.phone : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidPhone(phone) || password === '') return failure;

  // The lookup needs to read a profile before anyone is signed in, so it uses the service role.
  const lookup = await serviceClient()
    .from('profiles')
    .select('email, is_active')
    .eq('phone', normalisePhone(phone))
    .maybeSingle();

  if (lookup.error !== null || lookup.data === null) return failure;

  const profile = lookup.data as { email: string; is_active: boolean };
  if (!profile.is_active) return failure;

  const store = await cookies();
  const supabase = serverClient({
    getAll: () => store.getAll(),
    set: (name, value, options) => store.set({ name, value, ...options }),
  });

  const { error } = await supabase.auth.signInWithPassword({
    email: profile.email,
    password,
  });

  if (error !== null) return failure;

  // Read back through the signed-in client: the session now exists, so this is what RLS grants.
  const user = await getSessionUser(supabase);
  if (user === null) {
    // Authenticated but no profile the policies will return — an account not finished being set up.
    await supabase.auth.signOut();
    return Response.json(
      { error: 'Your account is not set up yet. Ask an administrator to finish it.' },
      { status: 403 },
    );
  }

  /*
   * Signing in is what "claimed" means now that an account arrives with its password set. Marked
   * here so the invitations list shows only the people who have never got in — the ones a resend
   * is for. Service role, because only a Super Admin may write invitations; a failure is ignored,
   * since it must never stand between someone and their sign-in.
   */
  await serviceClient()
    .from('invitations')
    .update({ status: 'claimed', claimed_at: new Date().toISOString() })
    .eq('profile_id', user.profile.id)
    .neq('status', 'claimed');

  return Response.json({
    ok: true,
    redirectTo: landingHref({
      roles: user.roles,
      hasClassAssignment: user.assignment !== null,
    }),
  });
}
