import { cookies } from 'next/headers';
import { serverClient, serviceClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import { getSessionUser } from '@/lib/data/supabase/core';
import { sendClassWelcome } from '@/lib/email/letters';

/**
 * Welcomes a visitor into the class they have just been enrolled in.
 *
 * Behind an API route because the Resend key is server-only: the conversion happens in the browser,
 * which can enrol the student but can never send the letter.
 *
 * Gated twice. The caller must be able to see the student through their own session, so only the
 * workforce of that class or an administrator can prompt the letter; and the letter is claimed
 * before it is sent, so however often this is called, a student is welcomed once.
 *
 * A delivery failure is reported, not thrown. The enrolment is already saved by the time this runs,
 * and the Sunday job sends any welcome this did not.
 */
export async function POST(request: Request): Promise<Response> {
  let body: { studentId?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read.' }, { status: 400 });
  }

  const studentId = typeof body.studentId === 'string' ? body.studentId : '';
  if (studentId === '') {
    return Response.json({ error: 'No student was named.' }, { status: 400 });
  }

  const store = await cookies();
  const supabase = serverClient({
    getAll: () => store.getAll(),
    set: (name, value, options) => store.set({ name, value, ...options }),
  }) as Client;

  const user = await getSessionUser(supabase);
  if (user === null) return Response.json({ error: 'Please sign in.' }, { status: 401 });

  // Read through the caller's own session, so row-level security decides whose students they reach.
  const { data: visible } = await supabase
    .from('students')
    .select('id')
    .eq('id', studentId)
    .maybeSingle();

  if (visible === null) {
    return Response.json({ error: 'That student could not be found.' }, { status: 404 });
  }

  // Service role to claim and send: the claim table has no policy that lets a session write to it.
  const outcome = await sendClassWelcome(serviceClient() as Client, studentId);

  if (outcome.status === 'failed') {
    console.error(`Class welcome not sent for student ${studentId}: ${outcome.reason}`);
  }

  return Response.json({ status: outcome.status });
}
