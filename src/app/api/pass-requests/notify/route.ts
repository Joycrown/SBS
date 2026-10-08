import { cookies } from 'next/headers';
import { serverClient, serviceClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import { getSessionUser } from '@/lib/data/supabase/core';
import { formatDate } from '@/lib/domain/calendar';
import { sendEmail } from '@/lib/email/send';
import { passApprovedEmail, passDeclinedEmail } from '@/lib/email/transactional';

/**
 * Tells a worker what became of their online prep request.
 *
 * Behind an API route because the Resend key is server-only: the decision is taken in the browser,
 * which can write the row but can never send the letter.
 *
 * A delivery failure is reported, not thrown. The decision is already recorded by the time this
 * runs, and an undelivered letter must not make an approval look like it failed — the worker can
 * still see the outcome in the app.
 */
export async function POST(request: Request): Promise<Response> {
  let body: {
    profileId?: unknown;
    prepSessionId?: unknown;
    approved?: unknown;
    reason?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read.' }, { status: 400 });
  }

  const profileId = typeof body.profileId === 'string' ? body.profileId : '';
  const prepSessionId = typeof body.prepSessionId === 'string' ? body.prepSessionId : '';
  const approved = body.approved === true;
  const reason = typeof body.reason === 'string' ? body.reason : null;

  if (profileId === '' || prepSessionId === '') {
    return Response.json({ error: 'No worker or session was named.' }, { status: 400 });
  }

  const store = await cookies();
  const supabase = serverClient({
    getAll: () => store.getAll(),
    set: (name, value, options) => store.set({ name, value, ...options }),
  }) as Client;

  const user = await getSessionUser(supabase);
  if (user === null) return Response.json({ error: 'Please sign in.' }, { status: 401 });
  if (!user.roles.includes('super_admin')) {
    return Response.json({ error: 'Only a Super Admin decides these.' }, { status: 403 });
  }

  /*
   * The recipient is read from the profile and the session, not from the request row.
   *
   * Declining deletes the request, so composing the letter from it meant a decline could never be
   * emailed: by the time this ran the row was gone and the lookup returned nothing. It also removes
   * any ordering constraint between saving the decision and sending the letter — the profile and
   * the Thursday both outlive the decision.
   *
   * Service role because the decision concerns someone else's record, and a Super Admin reading it
   * through their own session would lean on a policy that exists for a different job.
   */
  const service = serviceClient();

  const [profileResult, sessionResult] = await Promise.all([
    service.from('profiles').select('full_name, surname, email').eq('id', profileId).maybeSingle(),
    service.from('prep_sessions').select('session_date').eq('id', prepSessionId).maybeSingle(),
  ]);

  const profile = profileResult.data;
  const session = sessionResult.data;

  if (profile === null || session === null) {
    return Response.json({ error: 'That worker could not be found.' }, { status: 404 });
  }

  const sessionDate = formatDate(session.session_date);
  const letter = approved
    ? passApprovedEmail({
        to: profile.email,
        fullName: profile.full_name,
        surname: profile.surname,
        sessionDate,
      })
    : passDeclinedEmail({
        to: profile.email,
        fullName: profile.full_name,
        surname: profile.surname,
        sessionDate,
        reason,
      });

  const outcome = await sendEmail(letter);

  if (outcome.status !== 'sent') {
    console.error(`Pass decision not emailed to ${profile.email}: ${outcome.reason}`);
  }

  return Response.json({ status: outcome.status });
}
