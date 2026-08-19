'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu } from 'lucide-react';
import { Avatar } from '@/components/ui';
import { signOut } from '@/lib/auth/mockSession';
import { visibleNavItems } from '@/lib/domain/navigation';
import { PersonaSwitcher } from './PersonaSwitcher';
import { Sidebar } from './Sidebar';
import { useSession } from './SessionProvider';

export interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ title, subtitle, actions, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { session } = useSession();
  const [isNavOpen, setNavOpen] = useState(false);

  const items = visibleNavItems({
    roles: session.roles,
    hasClassAssignment: session.hasClassAssignment,
  });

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

  return (
    <div className="flex min-h-dvh">
      <Sidebar
        items={items}
        pathname={pathname}
        schoolYearLabel={session.schoolYearLabel}
        quarterLabel={session.quarterLabel}
        isOpen={isNavOpen}
        onClose={() => setNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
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

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-bold text-slate-900">{title}</h1>
              {subtitle === undefined ? null : (
                <p className="truncate text-xs text-slate-500">{subtitle}</p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden sm:block">
                <PersonaSwitcher />
              </div>
              {actions}
              <div className="flex items-center gap-2 border-l border-slate-100 pl-2">
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-semibold text-slate-900">{session.fullName}</p>
                  <p className="text-[11px] text-slate-500">
                    {session.className ??
                      (session.roles.includes('super_admin') ? 'Super Admin' : 'Workforce')}
                  </p>
                </div>
                <Avatar fullName={session.fullName} size="sm" />
                <button
                  type="button"
                  aria-label="Sign out"
                  onClick={() => {
                    signOut();
                    router.push('/login');
                  }}
                  className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <LogOut aria-hidden className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>
          </div>

          <div className="px-4 pb-2 sm:hidden">
            <PersonaSwitcher />
          </div>
        </header>

        <main className="flex-1 px-4 py-5">{children}</main>
      </div>
    </div>
  );
}
