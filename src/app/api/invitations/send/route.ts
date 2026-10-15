import { cookies } from 'next/headers';
import { serverClient, serviceClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import { getSessionUser } from '@/lib/data/supabase/core';
import { sendEmails } from '@/lib/email/send';
import { accountReadyEmail } from '@/lib/email/transactional';

/**
 * Sends the account-ready letter for one or more profiles.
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
    .select('id, full_name, surname, phone, email')
    .in('id', profileIds);

  if (error !== null || data === null) {
    return Response.json({ error: 'Those records could not be read.' }, { status: 500 });
  }

  // One batch rather than one request each: an import of 37 sent them all at once, and Resend's
  // limit of 10 a second refused 27 of them.
  const outcomes = await sendEmails(
    data.map((profile) =>
      accountReadyEmail({
        to: profile.email,
        fullName: profile.full_name,
        surname: profile.surname,
        phone: profile.phone,
      }),
    ),
  );
  const results = data.map((profile, index) => ({
    email: profile.email,
    ...(outcomes[index] ?? { status: 'failed' as const, reason: 'No outcome returned' }),
  }));

  return Response.json({
    sent: results.filter((row) => row.status === 'sent').length,
    skipped: results.filter((row) => row.status === 'skipped'),
    failed: results.filter((row) => row.status === 'failed'),
  });
}
