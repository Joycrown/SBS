import type { DateOnly } from '@/lib/data/types';
import { parseDateOnly } from './calendar';

/**
 * Attending prep online.
 *
 * Every workforce member owns a set number of online Thursdays for the year and takes one whenever
 * they need it — there is nothing to approve. Once they are spent, only a Super Admin can open
 * another Thursday for them, and each administrator may do that twice a week.
 */

/**
 * A grant has to arrive before the session is effectively under way, or the link is useless and the
 * worker is marked absent anyway. Workers claiming their own have no deadline: taking one at 19:05
 * simply means their minutes start then.
 */
export const GRANT_CUTOFF_HOUR_LAGOS = 15;

/** Grants a single administrator may issue for one Thursday. */
export const GRANTS_PER_ADMIN_PER_WEEK = 2;

const TIME_ZONE = 'Africa/Lagos';

export type ClaimBlock = 'exempt' | 'no_passes' | 'already_claimed' | 'combined_session';

export interface ClaimEligibility {
  canClaim: boolean;
  block: ClaimBlock | null;
}

export interface ClaimContext {
  isAlwaysRemote: boolean;
  remaining: number;
  alreadyClaimed: boolean;
  isCombinedSession: boolean;
}

/**
 * Whether a worker may take one of their own online Thursdays.
 *
 * Reasons are ordered most fundamental first: an always-remote worker never spends one at all, and
 * a session the whole workforce attends online costs nobody anything.
 */
export function claimEligibility(context: ClaimContext): ClaimEligibility {
  if (context.isAlwaysRemote) return { canClaim: false, block: 'exempt' };
  if (context.isCombinedSession) return { canClaim: false, block: 'combined_session' };
  if (context.alreadyClaimed) return { canClaim: false, block: 'already_claimed' };
  if (context.remaining <= 0) return { canClaim: false, block: 'no_passes' };

  return { canClaim: true, block: null };
}

export const CLAIM_BLOCK_MESSAGE: Record<ClaimBlock, string> = {
  exempt: 'You are approved to attend prep online every week, so you never need to take one.',
  no_passes:
    'You have used all your online Thursdays for this school year. A Super Admin can open one more for you.',
  already_claimed: 'You are already set to attend this Thursday online.',
  combined_session:
    'The whole workforce is meeting online this week, so you do not need to use one.',
};

export type GrantBlock = 'past_cutoff' | 'already_has_pass' | 'own_passes_left' | 'admin_limit';

export interface GrantEligibility {
  canGrant: boolean;
  block: GrantBlock | null;
}

export interface GrantContext {
  /** Passes this administrator has already granted for this session. */
  grantsByThisAdmin: number;
  workerHasPass: boolean;
  /** Their own remaining allowance: a grant is for someone who has run out. */
  workerRemaining: number;
  isPastCutoff: boolean;
}

export function grantEligibility(context: GrantContext): GrantEligibility {
  if (context.isPastCutoff) return { canGrant: false, block: 'past_cutoff' };
  if (context.workerHasPass) return { canGrant: false, block: 'already_has_pass' };
  if (context.workerRemaining > 0) return { canGrant: false, block: 'own_passes_left' };
  if (context.grantsByThisAdmin >= GRANTS_PER_ADMIN_PER_WEEK) {
    return { canGrant: false, block: 'admin_limit' };
  }

  return { canGrant: true, block: null };
}

export const GRANT_BLOCK_MESSAGE: Record<GrantBlock, string> = {
  past_cutoff: `Grants close at ${GRANT_CUTOFF_HOUR_LAGOS}:00 on the day of the session.`,
  already_has_pass: 'They are already set to attend this Thursday online.',
  own_passes_left:
    'They still have online Thursdays of their own to use, so they do not need a grant.',
  admin_limit: `You have granted your ${GRANTS_PER_ADMIN_PER_WEEK} for this Thursday.`,
};

/**
 * Whether the grant window for a session has closed.
 *
 * Compared in Lagos rather than the viewer's zone: an administrator travelling must not be able to
 * grant a pass the church's own clock says is too late.
 */
export function isPastGrantCutoff(sessionDate: DateOnly, now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const lookup = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? '00';

  const today = `${lookup('year')}-${lookup('month')}-${lookup('day')}`;
  // `hour12: false` renders midnight as 24 in some engines, which is the same day, not the next.
  const hour = Number(lookup('hour')) % 24;

  if (today > sessionDate) return true;
  if (today < sessionDate) return false;
  return hour >= GRANT_CUTOFF_HOUR_LAGOS;
}

/** Whole days from today until the session, negative once it has passed. */
export function daysUntilSession(sessionDate: DateOnly, today: DateOnly): number {
  const diff = parseDateOnly(sessionDate).getTime() - parseDateOnly(today).getTime();
  return Math.round(diff / 86_400_000);
}
