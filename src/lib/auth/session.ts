/**
 * Ends the session. The cookie is httpOnly, so the browser cannot clear it and this has to go
 * through the server — dropping it client-side would leave the refresh token valid.
 */
export async function endSession(): Promise<void> {
  // A failure still navigates away; leaving someone on the page with no feedback is worse.
  await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => undefined);
}
