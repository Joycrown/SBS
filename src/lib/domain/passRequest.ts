import type { DateOnly } from '@/lib/data/types';
import { parseDateOnly } from './calendar';

/**
 * Attending prep online.
 *
 * Every workforce member owns a set number of online Thursdays for the year, and each use is
 * requested and approved rather than taken. A request reserves nothing until a Super Admin approves
 * it: the room checks the status, so a pending request grants no access.
 *
 * A worker who has spent their allowance may still request, and a Super Admin may approve it as an
 * extra that costs no allowance — capped at two per administrator per Thursday.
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

export type RequestBlock =
  | 'exempt'
  | 'already_requested'
  | 'already_approved'
  | 'combined_session'
  | 'past_cutoff';

export interface RequestEligibility {
  canRequest: boolean;
  block: RequestBlock | null;
}

export interface RequestContext {
  isAlwaysRemote: boolean;
  /** A request already exists for this Thursday, awaiting a decision. */
  alreadyRequested: boolean;
  /** A request for this Thursday has already been approved. */
  alreadyApproved: boolean;
  isCombinedSession: boolean;
  /** Past the hour after which a Super Admin can no longer act on it. */
  isPastCutoff: boolean;
}

/**
 * Whether a worker may ask to attend this Thursday online.
 *
 * A spent allowance is deliberately not a block. Someone with none left may still ask, and a Super
 * Admin decides whether to approve it as an extra — refusing the request outright would leave them
 * with no way to raise the need at all.
 *
 * Reasons are ordered most fundamental first: an always-remote worker never needs one, and a session
 * the whole workforce attends online costs nobody anything.
 */
export function requestEligibility(context: RequestContext): RequestEligibility {
  if (context.isAlwaysRemote) return { canRequest: false, block: 'exempt' };
  if (context.isCombinedSession) return { canRequest: false, block: 'combined_session' };
  if (context.alreadyApproved) return { canRequest: false, block: 'already_approved' };
  if (context.alreadyRequested) return { canRequest: false, block: 'already_requested' };
  if (context.isPastCutoff) return { canRequest: false, block: 'past_cutoff' };

  return { canRequest: true, block: null };
}

export const REQUEST_BLOCK_MESSAGE: Record<RequestBlock, string> = {
  exempt: 'You are approved to attend prep online every week, so you never need to ask.',
  already_requested: 'Your request for this Thursday is waiting for a Super Admin.',
  already_approved: 'Your request for this Thursday has been approved.',
  combined_session:
    'The whole workforce is meeting online this week, so you do not need to ask.',
  past_cutoff: `Requests close at ${GRANT_CUTOFF_HOUR_LAGOS}:00 on the day of the session, so this Thursday can no longer be approved.`,
};

export type ApprovalBlock = 'past_cutoff' | 'already_decided' | 'admin_limit';

export interface ApprovalEligibility {
  canApprove: boolean;
  block: ApprovalBlock | null;
  /** True when approving this spends nothing, because the worker has none of their own left. */
  isExtra: boolean;
}

export interface ApprovalContext {
  /** Extra passes this administrator has already approved for this session. */
  extrasByThisAdmin: number;
  /** The request has already been approved or has lapsed. */
  isDecided: boolean;
  /** The worker's own remaining allowance. */
  workerRemaining: number;
  isPastCutoff: boolean;
}

/**
 * Whether a Super Admin may approve a request.
 *
 * The two-per-administrator cap applies only to extras — approvals for someone with nothing left.
 * Approving a Thursday a worker already owns costs the school nothing and is not rationed, or an
 * administrator would run out of approvals for passes that were never theirs to withhold.
 */
export function approvalEligibility(context: ApprovalContext): ApprovalEligibility {
  const isExtra = context.workerRemaining <= 0;

  if (context.isPastCutoff) return { canApprove: false, block: 'past_cutoff', isExtra };
  if (context.isDecided) return { canApprove: false, block: 'already_decided', isExtra };
  if (isExtra && context.extrasByThisAdmin >= GRANTS_PER_ADMIN_PER_WEEK) {
    return { canApprove: false, block: 'admin_limit', isExtra };
  }

  return { canApprove: true, block: null, isExtra };
}

export const APPROVAL_BLOCK_MESSAGE: Record<ApprovalBlock, string> = {
  past_cutoff: `Approvals close at ${GRANT_CUTOFF_HOUR_LAGOS}:00 on the day of the session.`,
  already_decided: 'This request has already been decided.',
  admin_limit: `You have approved your ${GRANTS_PER_ADMIN_PER_WEEK} extra passes for this Thursday.`,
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
