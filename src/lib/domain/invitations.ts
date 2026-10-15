import type { Invitation } from '@/lib/data/types';

/**
 * Where someone stands with their invitation, as an administrator needs to read it.
 *
 * The stored status alone is not enough: nothing marks an invitation expired, so a pending one past
 * its date is expired by the clock rather than by the database.
 */
export type InvitationState = 'signed_in' | 'pending' | 'expired' | 'revoked';

export function invitationState(
  invitation: Pick<Invitation, 'status' | 'expiresAt'>,
  now: Date = new Date(),
): InvitationState {
  if (invitation.status === 'claimed') return 'signed_in';
  if (invitation.status === 'revoked') return 'revoked';
  if (invitation.status === 'expired') return 'expired';
  return Date.parse(invitation.expiresAt) <= now.getTime() ? 'expired' : 'pending';
}

/** Whether a resend would help: everyone who has not yet got in. */
export function needsResend(state: InvitationState): boolean {
  return state === 'pending' || state === 'expired';
}

export const INVITATION_STATE_LABEL: Record<InvitationState, string> = {
  signed_in: 'Signed in',
  pending: 'Not signed in yet',
  expired: 'Expired',
  revoked: 'Revoked',
};

/** Expired first, then pending: the order an administrator should work through them. */
const ORDER: Record<InvitationState, number> = { expired: 0, pending: 1, revoked: 2, signed_in: 3 };

export function byUrgency(a: InvitationState, b: InvitationState): number {
  return ORDER[a] - ORDER[b];
}
