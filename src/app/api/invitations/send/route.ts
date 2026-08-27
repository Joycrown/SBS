import { cookies } from 'next/headers';
import { serverClient, serviceClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import { getSessionUser } from '@/lib/data/supabase/core';
import { INVITATION_DAYS } from '@/lib/data/supabase/workforce';
import { sendEmail } from '@/lib/email/send';
import { invitationEmail } from '@/lib/email/transactional';

/**
 * Sends the invitation letter for one or more profiles.
 *
 * Behind an API route because the Resend key is server-only: the repository runs in the browser, so
 * it can create an invitation but can never deliver one.
 *
 * A delivery failure is reported, not thrown. The profile and its invitation already exist by the
 * time this runs, and an undelivered letter is fixed by resending rather than by unwinding someone
 * out of the workforce.
 */
export async function POST(request: Request): Promise<Response> {
  let body: { profileIds?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read.' }, { status: 400 });
  }

  const profileIds = Array.isArray(body.profileIds)
    ? body.profileIds.filter((id): id is string => typeof id === 'string')
    : [];

  if (profileIds.length === 0) {
    return Response.json({ error: 'No one was named to invite.' }, { status: 400 });
  }

  const store = await cookies();
  const supabase = serverClient({
    getAll: () => store.getAll(),
    set: (name, value, options) => store.set({ name, value, ...options }),
  }) as Client;

  const user = await getSessionUser(supabase);
  if (user === null) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  if (!user.roles.includes('super_admin')) {
    return Response.json({ error: 'Only a Super Admin may send invitations.' }, { status: 403 });
  }

  // Service role to read the addresses: an invited profile has no session of its own yet.
  const { data, error } = await serviceClient()
    .from('profiles')
    .select('id, full_name, phone, email')
    .in('id', profileIds);

  if (error !== null || data === null) {
    return Response.json({ error: 'Those records could not be read.' }, { status: 500 });
  }

  const results = await Promise.all(
    data.map(async (profile) => {
      const outcome = await sendEmail(
        invitationEmail({
          to: profile.email,
          fullName: profile.full_name,
          phone: profile.phone,
          expiryDays: INVITATION_DAYS,
        }),
      );

      return { email: profile.email, ...outcome };
    }),
  );

  return Response.json({
    sent: results.filter((row) => row.status === 'sent').length,
    skipped: results.filter((row) => row.status === 'skipped'),
    failed: results.filter((row) => row.status === 'failed'),
  });
}
