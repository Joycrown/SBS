'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getRepository } from '@/lib/data/provider';
import { cachedSession, invalidateSession, patchCachedSession } from '@/lib/auth/sessionCache';
import { browserClient } from '@/lib/supabase/clients';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { AppRole, Quarter, SchoolYear, Uuid } from '@/lib/data/types';
import { TODAY } from '@/lib/domain/clock';

export interface SessionState {
  profileId: Uuid;
  fullName: string;
  roles: readonly AppRole[];
  hasClassAssignment: boolean;
  classId: Uuid | null;
  className: string | null;
  /**
   * Their class has been archived while they were still assigned to it. The class screens show it
   * greyed out until they are reassigned, and the database grants them nothing in it.
   */
  isClassArchived: boolean;
  schoolYearId: Uuid | null;
  schoolYearLabel: string;
  quarterId: Uuid | null;
  quarterLabel: string;
  /**
   * The active year and current quarter in full, not just their ids and labels.
   *
   * Carried here because the bootstrap already loaded them, and nearly every screen used to open by
   * fetching the year and then that year's quarter before it could issue a single query of its own —
   * two serial round trips, on every screen, for rows the shell was already holding.
   */
  year: SchoolYear | null;
  quarter: Quarter | null;
}

interface SessionContextValue {
  session: SessionState | null;
  /** False until the session has loaded, so a screen never renders against a half-known identity. */
  isReady: boolean;
  /**
   * Set when the session could not be loaded at all, as distinct from loading fine and finding no
   * profile. Telling someone their account is not set up when the network simply failed sends them
   * to an administrator over nothing.
   */
  loadError: string | null;
  retry: () => void;
  /** Shows a name they just corrected for themselves everywhere, without reloading the session. */
  rename: (fullName: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** The whole shell context in one round trip, resolved once per tab. */
function loadSession(): Promise<SessionState | null> {
  return cachedSession(async () => {
    const bootstrap = await getRepository().getSessionBootstrap(TODAY);
    if (bootstrap === null) return null;

    const { user, year, quarter, assignedClass } = bootstrap;

    return {
      profileId: user.profile.id,
      fullName: user.profile.fullName,
      roles: user.roles,
      hasClassAssignment: user.assignment !== null,
      classId: user.assignment?.classId ?? null,
      className: assignedClass?.class.name ?? null,
      isClassArchived: assignedClass?.class.isArchived ?? false,
      schoolYearId: year?.id ?? null,
      schoolYearLabel: year?.label ?? 'No active year',
      quarterId: quarter?.id ?? null,
      quarterLabel: quarter === null ? 'No current quarter' : quarter.label,
      year,
      quarter,
    };
  });
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (context === null) throw new Error('useSession must be used inside SessionProvider');
  return context;
}

/**
 * The signed-in user, resolved once per mount.
 *
 * Roles come from the database rather than anything the browser holds, and the middleware has
 * already turned away anyone without a session, so a null session here means the account exists in
 * Auth but has no profile the policies will return.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState | null>(null);
  const [isReady, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  /*
   * Starts the bootstrap while this first renders, rather than waiting for the effect below.
   *
   * Effects run only once the whole page has hydrated, which on a low-end phone is a noticeable
   * stretch spent with the network idle. Every screen is waiting on this one request, so it goes out
   * as early as the browser can send it. The effect then picks up the same cached promise. Browser
   * only: on the server there is no session to load.
   */
  useState(() => {
    if (typeof window !== 'undefined') void loadSession().catch(() => undefined);
  });

  const retry = useCallback(() => {
    // Without this the retry re-awaits the same rejected promise and fails identically.
    invalidateSession();
    setReady(false);
    setLoadError(null);
    setAttempt((current) => current + 1);
  }, []);

  /**
   * Reacts to the session changing underneath the app.
   *
   * The browser client refreshes the access token on its own roughly hourly. What it cannot do is
   * tell the screens about it, so without this a rejected refresh leaves the app rendering as if
   * signed in while every query quietly returns nothing. Signing out in another tab has the same
   * effect.
   */
  useEffect(() => {
    const client = browserClient();

    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        // The next person to sign in on this tab must not inherit this one's cached identity.
        invalidateSession();
        // Full reload rather than a state reset: the middleware then redirects to the login page,
        // which is the only place that can explain why they are no longer signed in.
        window.location.href = '/login';
        return;
      }

      // A refresh that produced no session means the refresh token was rejected — expired, revoked,
      // or already used. Treated the same as being signed out.
      if (event === 'TOKEN_REFRESHED') {
        void client.auth.getSession().then(({ data: current }) => {
          if (current.session === null) window.location.href = '/login';
        });
      }
    });

    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;

    void loadSession().then(
      (resolved) => {
        if (cancelled) return;
        setSession(resolved);
        setReady(true);
      },
      (error: unknown) => {
        if (cancelled) return;
        // A failure here is not the same as having no profile, and must not be reported as one.
        setLoadError(loadFailureMessage(error, 'your account'));
        setReady(true);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const rename = useCallback((fullName: string) => {
    patchCachedSession({ fullName });
    setSession((current) => (current === null ? null : { ...current, fullName }));
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ session, isReady, loadError, retry, rename }),
    [session, isReady, loadError, retry, rename],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
