import type { AppRole } from '@/lib/data/types';

export type NavIcon =
  | 'dashboard'
  | 'register'
  | 'students'
  | 'classes'
  | 'workforce'
  | 'prep'
  | 'calendar'
  | 'reports'
  | 'audit'
  | 'passes'
  | 'attendance';

/** Kept as a literal union so Next's typed routes can validate every nav destination. */
export type NavHref =
  | '/admin'
  | '/admin/classes'
  | '/admin/students'
  | '/admin/workforce'
  | '/admin/prep'
  | '/admin/passes'
  | '/admin/year'
  | '/admin/reports'
  | '/admin/audit'
  | '/class'
  | '/class/register'
  | '/class/students'
  | '/me/attendance'
  | '/me/prep';

export type NavSection = 'administration' | 'class' | 'personal';

export interface NavItem {
  href: NavHref;
  label: string;
  icon: NavIcon;
  section: NavSection;
  /** Roles that may see this item. */
  roles: readonly AppRole[];
  /** When true, the item only appears for someone assigned to a class this year. */
  requiresClassAssignment?: boolean;
}

export const SECTION_LABEL: Record<NavSection, string> = {
  administration: 'Administration',
  class: 'My class',
  personal: 'Me',
};

export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: '/admin',
    label: 'Dashboard',
    icon: 'dashboard',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/classes',
    label: 'Classes',
    icon: 'classes',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/students',
    label: 'Students',
    icon: 'students',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/workforce',
    label: 'Workforce',
    icon: 'workforce',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/prep',
    label: 'Prep attendance',
    icon: 'prep',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/passes',
    label: 'Pass requests',
    icon: 'passes',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/year',
    label: 'School year',
    icon: 'calendar',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/reports',
    label: 'Reports',
    icon: 'reports',
    section: 'administration',
    roles: ['super_admin'],
  },
  {
    href: '/admin/audit',
    label: 'Audit log',
    icon: 'audit',
    section: 'administration',
    roles: ['super_admin'],
  },

  {
    href: '/class',
    label: 'Overview',
    icon: 'dashboard',
    section: 'class',
    roles: ['workforce'],
    requiresClassAssignment: true,
  },
  {
    href: '/class/register',
    label: 'Register',
    icon: 'register',
    section: 'class',
    roles: ['workforce'],
    requiresClassAssignment: true,
  },
  {
    href: '/class/students',
    label: 'Roster',
    icon: 'students',
    section: 'class',
    roles: ['workforce'],
    requiresClassAssignment: true,
  },

  {
    href: '/me/attendance',
    label: 'My attendance',
    icon: 'attendance',
    section: 'personal',
    roles: ['workforce'],
  },
  {
    href: '/me/prep',
    label: 'Join prep class',
    icon: 'prep',
    section: 'personal',
    roles: ['workforce'],
  },
];

export interface NavAudience {
  roles: readonly AppRole[];
  hasClassAssignment: boolean;
}

export function visibleNavItems({ roles, hasClassAssignment }: NavAudience): NavItem[] {
  return NAV_ITEMS.filter((item) => {
    if (!item.roles.some((role) => roles.includes(role))) return false;
    if (item.requiresClassAssignment === true && !hasClassAssignment) return false;
    return true;
  });
}

/**
 * Longest matching href wins, so `/admin/students` does not also light up `/admin`.
 */
export function activeNavHref(pathname: string, items: readonly NavItem[]): NavHref | null {
  const matches = items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length);

  return matches[0]?.href ?? null;
}

export interface NavGroup {
  section: NavSection;
  label: string;
  items: NavItem[];
}

const SECTION_ORDER: readonly NavSection[] = ['administration', 'class', 'personal'];

export function groupNavItems(items: readonly NavItem[]): NavGroup[] {
  return SECTION_ORDER.flatMap((section) => {
    const matching = items.filter((item) => item.section === section);
    if (matching.length === 0) return [];

    return [{ section, label: SECTION_LABEL[section], items: matching }];
  });
}

export function landingHref({ roles, hasClassAssignment }: NavAudience): NavHref {
  if (roles.includes('super_admin')) return '/admin';
  if (hasClassAssignment) return '/class';
  return '/me/attendance';
}
