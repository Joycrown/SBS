'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  BookOpenCheck,
  CalendarDays,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  Mic,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { APP_NAME, CHURCH_SHORT_NAME } from '@/lib/config/church';
import { activeNavHref, groupNavItems, type NavIcon, type NavItem } from '@/lib/domain/navigation';
import { cn } from '@/lib/utils/cn';

const ICONS: Record<NavIcon, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  register: ClipboardList,
  students: GraduationCap,
  classes: BookOpenCheck,
  workforce: Users,
  prep: Mic,
  calendar: CalendarDays,
  reports: FileBarChart,
  attendance: UserCheck,
};

export interface SidebarProps {
  items: readonly NavItem[];
  pathname: string;
  schoolYearLabel: string;
  quarterLabel: string;
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({
  items,
  pathname,
  schoolYearLabel,
  quarterLabel,
  isOpen,
  onClose,
}: SidebarProps) {
  const activeHref = activeNavHref(pathname, items);
  const groups = groupNavItems(items);

  return (
    <>
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          'fixed inset-0 z-30 bg-slate-900/40 transition-opacity md:hidden',
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      <aside
        aria-label="Main navigation"
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-100 bg-white transition-transform',
          // Its own flex child at md+, so the nav list scrolls independently of the main pane.
          'md:relative md:h-full md:shrink-0 md:translate-x-0',
          isOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-4">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <Image
              src="/images/GofamintLogo.png"
              alt=""
              width={36}
              height={36}
              className="shrink-0"
            />
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight text-primary">{APP_NAME}</span>
              {/* The assembly, abbreviated: the full name cannot fit this column. */}
              <span className="block truncate text-[11px] leading-tight text-slate-500">
                {CHURCH_SHORT_NAME}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {schoolYearLabel} · {quarterLabel}
              </span>
            </span>
          </Link>

          <button
            type="button"
            aria-label="Close navigation"
            onClick={onClose}
            className="-mr-1 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:hidden"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          {groups.map((group) => (
            <div key={group.section}>
              {groups.length > 1 ? <p className="label-micro px-3 pb-1.5">{group.label}</p> : null}
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = ICONS[item.icon];
                  const isActive = item.href === activeHref;

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                          isActive
                            ? 'bg-primary text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        )}
                      >
                        <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
