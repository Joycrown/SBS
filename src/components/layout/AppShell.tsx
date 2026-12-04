'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, LogOut, Menu } from 'lucide-react';
import { Avatar, Spinner } from '@/components/ui';
import { endSession } from '@/lib/auth/session';
import type { AppRole } from '@/lib/data/types';
import { canVisit, landingHref, parentHref, visibleNavItems } from '@/lib/domain/navigation';
import { OfflineBanner } from './OfflineBanner';
import { PullIndicator, usePullToRefresh } from './PullToRefresh';
import { Sidebar } from './Sidebar';
import { usePendingPassRequests } from './usePendingPassRequests';
import { useSession } from './SessionProvider';



export interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  /**
   * The whole screen for the page: no sidebar and no header, for a display meant to be read from
   * across a room. Everything the shell checks — signed in, permitted, set up — still applies.
   */
  isBare?: boolean;
  children: React.ReactNode;
}

/**
 * What to call someone under their name in the header.
 *
 * Super Admin outranks a class: they administer the school rather than teaching in it, so a stale
 * class assignment must not label them by a class they do not take. For everyone else the class
 * comes first, because that is how a teacher thinks of themselves.
 */
function roleLabel(session: { className: string | null; roles: readonly AppRole[] }): string {
  if (session.roles.includes('super_admin')) return 'Super Admin';
  if (session.className !== null) return session.className;
  if (session.roles.includes('admin')) return 'Attendance admin';
  return 'Workforce';
}

export function AppShell({ title, subtitle, actions, isBare = false, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, isReady, loadError, retry } = useSession();
  const [isNavOpen, setNavOpen] = useState(false);
  // The pane that scrolls, held as state so pull-to-refresh attaches once it has rendered.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const reload = useCallback(() => window.location.reload(), []);
  const pull = usePullToRefresh(scroller, reload);

  const items =
    session === null
      ? []
      : visibleNavItems({
          roles: session.roles,
          hasClassAssignment: session.hasClassAssignment,
        });
  const backHref = parentHref(pathname, items);
  const isPermitted = session !== null && canVisit(pathname, items);

  /*
   * Called before the early returns below, as hooks must be, and gated on the role rather than on
   * the screen: only a Super Admin decides these, so nobody else opens a realtime channel for a
   * count they would never be shown.
   */
  const pendingPasses = usePendingPassRequests(
    session?.schoolYearId ?? '',
    !isBare && (session?.roles.includes('super_admin') ?? false),
  );

  // A role cannot reach every route, so land them somewhere they can rather than rendering a screen
  // with nothing active in the sidebar.
  useEffect(() => {
    if (session === null || isPermitted) return;
    router.replace(
      landingHref({ roles: session.roles, hasClassAssignment: session.hasClassAssignment }),
    );
  }, [isPermitted, router, session]);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isNavOpen) return;

    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setNavOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
    };
  }, [isNavOpen]);

  /*
   * The first load of a tab, before the session is known.
   *
   * Only the first: the session is cached for the life of the tab, so navigating between pages does
   * not come back through here. The chrome is drawn rather than a bare spinner, so the header and
   * the page title appear immediately and the layout does not jump once the roles arrive — the
   * sidebar is the one part that cannot be drawn yet, because which items it holds depends on them.
   */
  if (!isReady && isBare) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <Spinner label="Loading your account" />
      </div>
    );
  }

  if (!isReady) {
    return (
      <div data-viewport-locked className="flex h-dvh overflow-hidden">
        <div className="hidden w-64 shrink-0 border-r border-slate-100 bg-white md:block" />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-b border-slate-100 bg-white/95">
            <div className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-base font-bold text-slate-900">{title}</h1>
                {subtitle === undefined ? null : (
                  <p className="truncate text-xs text-slate-500">{subtitle}</p>
                )}
              </div>
            </div>
          </header>
          <div className="flex flex-1 items-center justify-center">
            <Spinner label="Loading your account" />
          </div>
        </div>
      </div>
    );
  }

  // A failure to load is not the same as having no profile: retrying is the right offer, where
  // "ask an administrator" would send someone away over a dropped connection.
  if (loadError !== null) {
    return (
      <div className="flex h-dvh items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <h1 className="text-base font-bold text-slate-900">Could not load your account</h1>
          <p className="mt-2 text-sm text-slate-500">{loadError}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (session === null) {
    return (
      <div className="flex h-dvh items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <h1 className="text-base font-bold text-slate-900">Your account is not set up yet</h1>
          <p className="mt-2 text-sm text-slate-500">
            You are signed in, but no Sunday Bible School record is linked to this account. Ask an
            administrator to finish setting it up.
          </p>
          <button
            type="button"
            onClick={() => {
              void endSession().then(() => router.push('/login'));
            }}
            className="mt-4 rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (isBare) {
    return (
      // Scrolls its own pane like the full shell does, so pull-to-refresh works here too. Never
      // sideways, for the reason the full shell's pane is not.
      <div
        ref={setScroller}
        data-viewport-locked
        className="flex h-dvh flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain"
      >
        <PullIndicator {...pull} />
        <OfflineBanner />
        <main className="flex flex-1 flex-col">{isPermitted ? children : null}</main>
      </div>
    );
  }

  return (
    /* The shell owns the viewport and the main pane scrolls on its own, so a wheel over the
       sidebar cannot move the page behind it. */
    <div data-viewport-locked className="flex h-dvh overflow-hidden">
      <Sidebar
        items={items}
        pathname={pathname}
        schoolYearLabel={session.schoolYearLabel}
        quarterLabel={session.quarterLabel}
        isOpen={isNavOpen}
        onClose={() => setNavOpen(false)}
        badges={{ '/admin/passes': pendingPasses }}
      />

      {/*
       * Scrolls down, never sideways. A pane that scrolls one way scrolls the other too unless told
       * not to, so anything a little wider than a phone let the whole page be dragged left into
       * blank space. Wide tables and tab strips keep their own sideways scroll, inside themselves.
       */}
      <div
        ref={setScroller}
        className="flex min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain"
      >
        <PullIndicator {...pull} />
        <OfflineBanner />
        <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3">
            <button
              type="button"
              aria-label="Open navigation"
              aria-expanded={isNavOpen}
              onClick={() => setNavOpen(true)}
              className="-ml-1 rounded-lg p-2.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:hidden"
            >
              <Menu aria-hidden className="h-5 w-5" />
            </button>

            {backHref === null ? null : (
              <Link
                href={backHref}
                aria-label="Back"
                className="-ml-1 rounded-lg p-2.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <ArrowLeft aria-hidden className="h-5 w-5" />
              </Link>
            )}

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-bold text-slate-900">{title}</h1>
              {subtitle === undefined ? null : (
                <p className="truncate text-xs text-slate-500">{subtitle}</p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {actions}
              <div className="flex items-center gap-2 border-l border-slate-100 pl-2">
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-semibold text-slate-900">{session.fullName}</p>
                  <p className="text-[11px] text-slate-500">{roleLabel(session)}</p>
                </div>
                <Avatar fullName={session.fullName} size="sm" />
                <button
                  type="button"
                  aria-label="Sign out"
                  onClick={() => {
                    void endSession().then(() => router.push('/login'));
                  }}
                  className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <LogOut aria-hidden className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-5">{isPermitted ? children : null}</main>
      </div>
    </div>
  );
}
