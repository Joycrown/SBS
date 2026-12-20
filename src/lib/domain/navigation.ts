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
  | 'account'
  | 'passes'
  | 'shield'
  | 'attendance'
  | 'live';

/** Kept as a literal union so Next's typed routes can validate every nav destination. */
export type NavHref =
  | '/admin'
  | '/admin/classes'
  | '/admin/students'
  | '/admin/workforce'
  | '/admin/attendance'
  | '/admin/passes'
  | '/admin/year'
  | '/admin/reshuffle'
  | '/admin/reports'
  | '/admin/administrators'
  | '/live'
  | '/class'
  | '/class/register'
  | '/class/students'
  | '/class/history'
  | '/me/attendance'
  | '/me/prep'
  | '/me/account';

export type NavSection = 'school' | 'administration' | 'class' | 'personal';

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
  school: 'Sunday school',
  administration: 'Administration',
  class: 'My class',
  personal: 'Me',
};

export const NAV_ITEMS: readonly NavItem[] = [
  /*
   * Everyone signed in, and first. The live count is the one screen the whole school shares on a
   * Sunday morning, whatever else each person does.
   */
  {
    href: '/live',
    label: 'Live attendance',
    icon: 'live',
    section: 'school',
    roles: ['super_admin', 'admin', 'workforce'],
  },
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
    // An admin's only screen. A Super Admin sees it too — the same marking, without having to open
    // a worker's record one at a time.
    href: '/admin/attendance',
    // Named for whose attendance it is: "Attendance" alone read as the students' register, and an
    // admin looking for the workforce did not recognise it as theirs.
    label: 'Workforce attendance',
    icon: 'attendance',
    section: 'administration',
    roles: ['super_admin', 'admin'],
  },
  {
    // Approving an online Thursday is the Super Admin's alone: an admin marks attendance, but
    // spending the school's grant allowance is not theirs to do. So is making a class online for
    // everyone, or adding one on another day, which is done from the same screen.
    href: '/admin/passes',
    label: 'Prep & passes',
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
    href: '/admin/reshuffle',
    label: 'Annual reshuffle',
    icon: 'classes',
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
  /*
   * Last in the section, and Super Admin only.
   *
   * It administers the administrators rather than the school, so it is the least-used screen here —
   * and the one an attendance admin must never see, since it is where their own role is taken away.
   */
  {
    href: '/admin/administrators',
    label: 'Administrators',
    icon: 'shield',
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
    href: '/class/history',
    label: 'Class history',
    icon: 'calendar',
    section: 'class',
    roles: ['workforce'],
    requiresClassAssignment: true,
  },

  /*
   * Everyone's own record, whatever else they do. An administrator still sits the Thursday prep
   * class and still attends on Sunday, so their attendance is theirs to see — unlike "My class",
   * which only means something to someone who teaches one.
   */
  {
    href: '/me/attendance',
    label: 'My attendance',
    icon: 'attendance',
    section: 'personal',
    roles: ['super_admin', 'admin', 'workforce'],
  },
  {
    href: '/me/prep',
    label: 'Prep class',
    icon: 'prep',
    section: 'personal',
    roles: ['super_admin', 'admin', 'workforce'],
  },
  /*
   * Everyone, whatever else they do. An account is created with the surname as its password, so
   * every worker begins with one somebody else chose and knows — there has to be somewhere to
   * change it that does not involve losing access first and asking for a reset link.
   */
  {
    href: '/me/account',
    label: 'Your account',
    icon: 'account',
    section: 'personal',
    roles: ['super_admin', 'admin', 'workforce'],
  },
];

export interface NavAudience {
  roles: readonly AppRole[];
  hasClassAssignment: boolean;
}

export function visibleNavItems({ roles, hasClassAssignment }: NavAudience): NavItem[] {
  /*
   * A Super Admin administers the school rather than teaching in it, so "My class" is hidden even
   * when the profile also carries the workforce role and a stale assignment — those screens would
   * have nothing to show them.
   *
   * Only that section. An administrator still sits Thursday prep and still attends on Sunday, so
   * the personal section stays: their own attendance is as much theirs as anyone's.
   */
  const teachesNoClass = roles.includes('super_admin');

  return NAV_ITEMS.filter((item) => {
    if (teachesNoClass && item.section === 'class') return false;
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

/**
 * Whether a path sits under any destination this person can see. Sub-pages such as
 * `/admin/students/<id>` count, because they hang off a visible parent. Paths outside the nav tree
 * entirely (`/login`, `/`) are permitted — they render their own shell-less screens.
 */
export function canVisit(pathname: string, items: readonly NavItem[]): boolean {
  const sections = new Set(NAV_ITEMS.map((item) => `/${item.href.split('/')[1] ?? ''}`));
  const root = `/${pathname.split('/')[1] ?? ''}`;
  if (!sections.has(root)) return true;

  return activeNavHref(pathname, items) !== null;
}

/**
 * Parent route for a sub-page, or null when the path is itself a navigation destination. Drives the
 * header back arrow, which must not appear where there is nothing above the current screen.
 */
export function parentHref(pathname: string, items: readonly NavItem[]): NavHref | null {
  const destinations = new Set<string>(items.map((item) => item.href));
  if (destinations.has(pathname)) return null;

  const segments = pathname.split('/').filter((segment) => segment !== '');

  while (segments.length > 1) {
    segments.pop();
    const candidate = `/${segments.join('/')}`;
    if (destinations.has(candidate)) return candidate as NavHref;
  }

  return null;
}

export interface NavGroup {
  section: NavSection;
  label: string;
  items: NavItem[];
}

const SECTION_ORDER: readonly NavSection[] = ['school', 'administration', 'class', 'personal'];

export function groupNavItems(items: readonly NavItem[]): NavGroup[] {
  return SECTION_ORDER.flatMap((section) => {
    const matching = items.filter((item) => item.section === section);
    if (matching.length === 0) return [];

    return [{ section, label: SECTION_LABEL[section], items: matching }];
  });
}

export function landingHref({ roles, hasClassAssignment }: NavAudience): NavHref {
  if (roles.includes('super_admin')) return '/admin';
  // An admin's only administration screen. Checked before the class, since someone holding both
  // roles opened the app to do the job the extra role gave them.
  if (roles.includes('admin')) return '/admin/attendance';
  if (hasClassAssignment) return '/class';
  return '/me/attendance';
}
