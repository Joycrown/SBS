import { activateWorkers } from '@/lib/auth/activate';
import type { Repository } from '@/lib/data/repository';
import type { Uuid } from '@/lib/data/types';
import { describeSendGap, sendInvitations } from '@/lib/email/client';

export interface ResendTarget {
  profileId: Uuid;
  fullName: string;
  /** Their invitation, when one exists. A seeded account has none, and is still sent the letter. */
  invitationId: Uuid | null;
  /** Whether they already have a sign-in. Without one, the letter's password would not work. */
  hasSignIn: boolean;
}

/**
 * Everything "resend the invitation" has to do, in the order it has to happen.
 *
 * The invitation's date is refreshed so it stops reading as expired; a sign-in is created if they
 * never got one, since the letter tells them to sign in with their surname; then the letter goes.
 * Shared by the worker card and both invitation lists, so the three cannot drift apart.
 */
export async function resendInvitation(
  repository: Repository,
  target: ResendTarget,
): Promise<{ tone: 'success' | 'error'; message: string }> {
  if (target.invitationId !== null) await repository.resendInvitation(target.invitationId);

  const activation = target.hasSignIn ? null : await activateWorkers([target.profileId]);
  const gap = describeSendGap(await sendInvitations([target.profileId]));

  if (gap !== null) return { tone: 'error', message: gap };

  const noSignIn = activation !== null && activation.activated === 0;
  return {
    tone: 'success',
    message: noSignIn
      ? `Invitation resent to ${target.fullName}, but they could not be given a password — check their surname is recorded.`
      : `Invitation resent to ${target.fullName}.`,
  };
}
