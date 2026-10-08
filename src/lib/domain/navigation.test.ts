import { describe, expect, it } from 'vitest';
import {
  NAV_ITEMS,
  activeNavHref,
  canVisit,
  groupNavItems,
  landingHref,
  parentHref,
  visibleNavItems,
} from './navigation';

describe('nav item integrity', () => {
  it('gives every item a unique href', () => {
    const hrefs = NAV_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('never shows two identical labels to the same person', () => {
    const audiences = [
      { roles: ['super_admin'] as const, hasClassAssignment: false },
      { roles: ['workforce'] as const, hasClassAssignment: true },
      { roles: ['super_admin', 'workforce'] as const, hasClassAssignment: true },
    ];

    for (const audience of audiences) {
      const labels = visibleNavItems(audience).map((i) => i.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });
});

describe('groupNavItems', () => {
  it('gives a Super Admin administration and their own record, but no class', () => {
    // Administering the school is not teaching in it — but an admin still sits prep and attends.
    const groups = groupNavItems(
      visibleNavItems({ roles: ['super_admin', 'workforce'], hasClassAssignment: true }),
    );

    expect(groups.map((g) => g.section)).toEqual(['school', 'administration', 'personal']);
  });

  it('groups an assigned worker into class and personal', () => {
    const groups = groupNavItems(
      visibleNavItems({ roles: ['workforce'], hasClassAssignment: true }),
    );

    expect(groups.map((g) => g.section)).toEqual(['school', 'class', 'personal']);
  });

  it('omits a section with no visible items', () => {
    const groups = groupNavItems(
      visibleNavItems({ roles: ['workforce'], hasClassAssignment: false }),
    );

    expect(groups.map((g) => g.section)).toEqual(['school', 'personal']);
  });

  it('loses no item while grouping', () => {
    const items = visibleNavItems({
      roles: ['super_admin', 'workforce'],
      hasClassAssignment: true,
    });
    const grouped = groupNavItems(items).flatMap((g) => g.items);

    expect(grouped).toHaveLength(items.length);
  });
});

describe('visibleNavItems', () => {
  it('gives a Super Admin the administration items', () => {
    const items = visibleNavItems({ roles: ['super_admin'], hasClassAssignment: false });

    expect(items.map((i) => i.href)).toContain('/admin');
    expect(items.map((i) => i.href)).toContain('/admin/reports');
  });

  it('hides administration items from workforce', () => {
    const items = visibleNavItems({ roles: ['workforce'], hasClassAssignment: true });

    expect(items.every((i) => !i.href.startsWith('/admin'))).toBe(true);
  });

  it('hides class items from a worker with no assignment', () => {
    const items = visibleNavItems({ roles: ['workforce'], hasClassAssignment: false });

    expect(items.every((i) => !i.href.startsWith('/class'))).toBe(true);
    expect(items.map((i) => i.href)).toContain('/me/attendance');
  });

  it('shows class items once a worker is assigned', () => {
    const items = visibleNavItems({ roles: ['workforce'], hasClassAssignment: true });

    expect(items.map((i) => i.href)).toContain('/class/register');
  });

  it('keeps a Super Admin out of the class screens but not their own record', () => {
    // A stale workforce role or class assignment must not put "My class" in front of someone whose
    // account exists to administer the school. Their own attendance is a different matter.
    const hrefs = visibleNavItems({
      roles: ['super_admin', 'workforce'],
      hasClassAssignment: true,
    }).map((item) => item.href);

    expect(hrefs).toContain('/admin');
    expect(hrefs).not.toContain('/class/register');
    expect(hrefs).toContain('/me/attendance');
    expect(hrefs).toContain('/me/prep');
  });

  it('gives an attendance admin their own record too', () => {
    const hrefs = visibleNavItems({ roles: ['admin'], hasClassAssignment: false }).map(
      (item) => item.href,
    );

    expect(hrefs).toContain('/me/attendance');
    expect(hrefs).toContain('/me/prep');
  });

  it('shows the live attendance page to every role', () => {
    for (const roles of [['super_admin'], ['admin'], ['workforce']] as const) {
      const hrefs = visibleNavItems({ roles, hasClassAssignment: false }).map((item) => item.href);

      expect(hrefs).toContain('/live');
    }
  });

  it('returns nothing for a profile with no roles', () => {
    expect(visibleNavItems({ roles: [], hasClassAssignment: true })).toHaveLength(0);
  });

  it('never exposes an item to a role it does not list', () => {
    for (const item of NAV_ITEMS) {
      const outsiders = (['super_admin', 'workforce'] as const).filter(
        (role) => !item.roles.includes(role),
      );

      for (const role of outsiders) {
        const visible = visibleNavItems({ roles: [role], hasClassAssignment: true });
        expect(visible).not.toContain(item);
      }
    }
  });
});

describe('activeNavHref', () => {
  const items = visibleNavItems({ roles: ['super_admin'], hasClassAssignment: false });

  it('matches an exact path', () => {
    expect(activeNavHref('/admin/students', items)).toBe('/admin/students');
  });

  it('prefers the longest match so a parent does not also activate', () => {
    expect(activeNavHref('/admin/students/student-1', items)).toBe('/admin/students');
  });

  it('keeps Classes active on a single class roster', () => {
    expect(activeNavHref('/admin/classes/class-adults-a', items)).toBe('/admin/classes');
  });

  it('keeps the dashboard active only on its own path', () => {
    expect(activeNavHref('/admin', items)).toBe('/admin');
  });

  it('does not match a path that merely shares a prefix', () => {
    expect(activeNavHref('/admin/studentsomething', items)).toBe('/admin');
  });

  it('returns null when nothing matches', () => {
    expect(activeNavHref('/somewhere-else', items)).toBeNull();
  });
});

describe('canVisit', () => {
  const admin = visibleNavItems({ roles: ['super_admin'], hasClassAssignment: false });
  const teacher = visibleNavItems({ roles: ['workforce'], hasClassAssignment: true });

  it('permits a destination the person can see', () => {
    expect(canVisit('/admin/classes', admin)).toBe(true);
    expect(canVisit('/class/register', teacher)).toBe(true);
  });

  it('permits a sub-page hanging off a visible destination', () => {
    expect(canVisit('/admin/classes/class-adults-a', admin)).toBe(true);
    expect(canVisit('/admin/students/student-0001', admin)).toBe(true);
  });

  it('refuses an admin route for class workforce', () => {
    expect(canVisit('/admin/classes', teacher)).toBe(false);
    expect(canVisit('/admin/classes/class-adults-a', teacher)).toBe(false);
    expect(canVisit('/admin', teacher)).toBe(false);
  });

  it('refuses a class route for a worker with no assignment', () => {
    const unassigned = visibleNavItems({ roles: ['workforce'], hasClassAssignment: false });

    expect(canVisit('/class/register', unassigned)).toBe(false);
    expect(canVisit('/me/attendance', unassigned)).toBe(true);
  });

  it('permits paths outside the navigation tree, which render their own shell', () => {
    expect(canVisit('/login', teacher)).toBe(true);
    expect(canVisit('/', teacher)).toBe(true);
  });
});

describe('parentHref', () => {
  const items = visibleNavItems({
    roles: ['super_admin', 'workforce'],
    hasClassAssignment: true,
  });

  it('returns nothing for a navigation destination', () => {
    expect(parentHref('/admin/students', items)).toBeNull();
    expect(parentHref('/class/register', items)).toBeNull();
    expect(parentHref('/admin', items)).toBeNull();
  });

  it('returns the nearest destination above a sub-page', () => {
    expect(parentHref('/admin/students/student-0001', items)).toBe('/admin/students');
    expect(parentHref('/admin/workforce/import', items)).toBe('/admin/workforce');
  });

  it('climbs past segments that are not destinations', () => {
    expect(parentHref('/admin/students/student-0001/scores', items)).toBe('/admin/students');
  });

  it('returns nothing for a path outside the navigation tree', () => {
    expect(parentHref('/somewhere/else', items)).toBeNull();
  });

  it('never points at a destination the person cannot see', () => {
    const workforceOnly = visibleNavItems({ roles: ['workforce'], hasClassAssignment: true });

    expect(parentHref('/admin/students/student-0001', workforceOnly)).toBeNull();
  });
});

describe('landingHref', () => {
  it('sends a Super Admin to administration', () => {
    expect(landingHref({ roles: ['super_admin'], hasClassAssignment: true })).toBe('/admin');
  });

  it('sends an assigned worker to their class', () => {
    expect(landingHref({ roles: ['workforce'], hasClassAssignment: true })).toBe('/class');
  });

  it('sends an unassigned worker to their own attendance', () => {
    expect(landingHref({ roles: ['workforce'], hasClassAssignment: false })).toBe('/me/attendance');
  });
});
