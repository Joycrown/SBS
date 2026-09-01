import type { AppRole } from '@/lib/data/types';

/**
 * Who may have an administrative role taken away, and when.
 *
 * Kept out of the screen so the rule can be tested without a database, and so the same reasoning is
 * available to anything else that ever revokes a role.
 */

export type RemovalBlock = 'last_super_admin' | 'not_an_administrator';

export interface Removal {
  canRemove: boolean;
  block: RemovalBlock | null;
}

export interface RemovalContext {
  /** The role being taken away. */
  role: AppRole;
  /** How many people hold `super_admin`, including this one. */
  superAdminCount: number;
}

/**
 * The last Super Admin cannot be stripped of the role.
 *
 * Granting `super_admin` is a deliberate act at the database — there is no screen for it — so an app
 * with none has no way back to having one. That makes removing the last one unrecoverable without a
 * database session, which is not a state a button should be able to reach. Removing your own is
 * otherwise allowed: someone handing over should not need a second person to do it for them.
 */
export function removalEligibility(context: RemovalContext): Removal {
  if (context.role !== 'super_admin' && context.role !== 'admin') {
    return { canRemove: false, block: 'not_an_administrator' };
  }

  if (context.role === 'super_admin' && context.superAdminCount <= 1) {
    return { canRemove: false, block: 'last_super_admin' };
  }

  return { canRemove: true, block: null };
}

export const REMOVAL_BLOCK_MESSAGE: Record<RemovalBlock, string> = {
  last_super_admin:
    'The last Super Admin cannot be removed. Make someone else a Super Admin first, or the school would have nobody able to administer it.',
  not_an_administrator: 'That role is not an administrative one.',
};

/** How each role reads on screen, and what it lets someone do. */
export const ROLE_LABEL: Partial<Record<AppRole, string>> = {
  super_admin: 'Super Admin',
  admin: 'Attendance admin',
};

export const ROLE_SUMMARY: Partial<Record<AppRole, string>> = {
  super_admin: 'Everything: students, classes, the school year, reports and pass requests.',
  admin: 'Marking workforce attendance, and nothing else.',
};
