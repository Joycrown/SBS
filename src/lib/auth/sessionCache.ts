import type { SessionState } from '@/components/layout/SessionProvider';

/**
 * The resolved session, held for the life of the tab.
 *
 * `SessionProvider` sits in a layout, but a client component in a layout still remounts on every
 * navigation, so without this each page paid the bootstrap round trip again — and the shell shows a
 * full-screen spinner while it is in flight, which is why moving between pages flashed a spinner
 * even though nothing about the signed-in user had changed.
 *
 * A module variable is safe here in a way it would not be on the server: every importer is a client
 * component, so the value is per-tab and per-user by construction.
 *
 * Its own module rather than living in `SessionProvider`, because `endSession` has to clear it too
 * and importing the provider from there would close a cycle through `AppShell`.
 */
let cached: Promise<SessionState | null> | null = null;

export function cachedSession(
  load: () => Promise<SessionState | null>,
): Promise<SessionState | null> {
  cached ??= load().catch((error: unknown) => {
    // A failure must not be remembered, or one dropped connection breaks every page until reload.
    cached = null;
    throw error;
  });

  return cached;
}

/**
 * Applies a change the signed-in person just made to themselves — their name — to the held session,
 * so the next page shows it without another round trip, and without the stale one coming back.
 */
export function patchCachedSession(patch: Partial<SessionState>): void {
  if (cached === null) return;
  cached = cached.then((session) => (session === null ? null : { ...session, ...patch }));
}

/** Drops the cached session, so the next mount re-reads it. */
export function invalidateSession(): void {
  cached = null;
}
