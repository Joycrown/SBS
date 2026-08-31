import { browserClient } from '@/lib/supabase/clients';

export interface ActivationResult {
  activated: number;
  skipped: Array<{ fullName: string; reason: string }>;
}

/**
 * Gives new workers a sign-in with their surname as the password.
 *
 * Called after a create or import has already committed, so a failure here is reported but never
 * treated as the creation failing — the workers exist either way, and the emailed invitation still
 * works as a route in.
 */
export async function activateWorkers(profileIds: readonly string[]): Promise<ActivationResult> {
  const empty: ActivationResult = { activated: 0, skipped: [] };
  if (profileIds.length === 0) return empty;

  // The caller's own token, so the route can confirm a Super Admin is asking. The service key it
  // uses internally bypasses RLS, so this is the only thing standing between the endpoint and
  // anyone able to reach it.
  const { data } = await browserClient().auth.getSession();
  const token = data.session?.access_token;
  if (token === undefined) return empty;

  const response = await fetch('/api/workforce/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ profileIds }),
  });

  if (!response.ok) return empty;
  return (await response.json()) as ActivationResult;
}

/** What to tell the administrator, or null when every worker was given a sign-in. */
export function describeActivation(result: ActivationResult): string | null {
  if (result.skipped.length === 0) return null;

  const names = result.skipped.map((entry) => entry.fullName).join(', ');
  return `${result.skipped.length} could not be given a password (${names}). They can still use the emailed invitation.`;
}
