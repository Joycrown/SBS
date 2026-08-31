import { invalidateSession } from './sessionCache';

/**
 * Ends the session. The cookie is httpOnly, so the browser cannot clear it and this has to go
 * through the server — dropping it client-side would leave the refresh token valid.
 */
export async function endSession(): Promise<void> {
  // The cached session is held for the life of the tab, so it has to be dropped here too: the
  // auth listener fires on Supabase's own sign-out, which a server-side cookie clear does not
  // trigger, and without this the next sign-in on this tab would render as the previous person.
  invalidateSession();

  // A failure still navigates away; leaving someone on the page with no feedback is worse.
  await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => undefined);
}
