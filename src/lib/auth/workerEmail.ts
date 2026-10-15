import { browserClient } from '@/lib/supabase/clients';

export type EmailChangeResult = { ok: true; email: string } | { ok: false; error: string };

/**
 * Corrects a worker's email address, on their profile and their sign-in together.
 *
 * Through a server route because the sign-in can only be changed with the service key. The caller's
 * own token goes with it so the route can confirm a Super Admin is asking.
 */
export async function changeWorkerEmail(
  profileId: string,
  email: string,
): Promise<EmailChangeResult> {
  const { data } = await browserClient().auth.getSession();
  const token = data.session?.access_token;
  if (token === undefined) return { ok: false, error: 'Please sign in again.' };

  try {
    const response = await fetch('/api/workforce/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId, email }),
    });
    const body = (await response.json().catch(() => ({}))) as { email?: string; error?: string };

    if (!response.ok || body.email === undefined) {
      return { ok: false, error: body.error ?? 'The email address could not be changed.' };
    }
    return { ok: true, email: body.email };
  } catch {
    return { ok: false, error: 'The email address could not be changed. Check your connection.' };
  }
}
