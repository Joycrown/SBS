'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getRepository } from '@/lib/data/provider';
import { browserClient } from '@/lib/supabase/clients';
import type { SessionUser } from '@/lib/data/repository';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { AppRole, Uuid } from '@/lib/data/types';
import { TODAY } from '@/lib/domain/clock';

export interface SessionState {
  profileId: Uuid;
  fullName: string;
  roles: readonly AppRole[];
  hasClassAssignment: boolean;
  classId: Uuid | null;
  className: string | null;
  schoolYearId: Uuid | null;
  schoolYearLabel: string;
  quarterId: Uuid | null;
  quarterLabel: string;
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
}

const SessionContext = createContext<SessionContextValue | null>(null);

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

  const retry = useCallback(() => {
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

    void (async () => {
      const repository = getRepository();

      let user: SessionUser | null;
      try {
        user = await repository.getSessionUser();
      } catch (error) {
        if (cancelled) return;
        // A failure here is not the same as having no profile, and must not be reported as one.
        setLoadError(loadFailureMessage(error, 'your account'));
        setReady(true);
        return;
      }
      if (cancelled) return;

      if (user === null) {
        setReady(true);
        return;
      }

      // Context labels are separate reads; a failure there must not hide who you are.
      const [year, assigned] = await Promise.all([
        repository.getActiveSchoolYear().catch(() => null),
        user.assignment === null
          ? Promise.resolve(null)
          : repository.getClass(user.assignment.classId).catch(() => null),
      ]);
      if (cancelled) return;

      const quarter =
        year === null ? null : await repository.getCurrentQuarter(year.id, TODAY).catch(() => null);
      if (cancelled) return;

      setSession({
        profileId: user.profile.id,
        fullName: user.profile.fullName,
        roles: user.roles,
        hasClassAssignment: user.assignment !== null,
        classId: user.assignment?.classId ?? null,
        className: assigned?.class.name ?? null,
        schoolYearId: year?.id ?? null,
        schoolYearLabel: year?.label ?? 'No active year',
        quarterId: quarter?.id ?? null,
        quarterLabel: quarter === null ? 'No current quarter' : quarter.label,
      });
      setReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const value = useMemo<SessionContextValue>(
    () => ({ session, isReady, loadError, retry }),
    [session, isReady, loadError, retry],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
