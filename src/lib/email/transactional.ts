import { claimUrl, prepJoinUrl } from './config';
import { compose } from './layout';
import type { EmailMessage } from './send';

/**
 * Transactional mail uses the same letterform as the pastoral letters, minus the signature: nobody
 * signs a password link. The eyebrow and the button carry what the signature would have.
 */
export function invitationEmail(input: {
  to: string;
  fullName: string;
  phone: string;
  expiryDays: number;
}): EmailMessage {
  return compose({
    to: input.to,
    subject: 'Set up your Sunday Bible School account',
    eyebrow: 'Workforce invitation',
    paragraphs: [
      `Dear ${input.fullName},`,
      'You have been added to the Sunday Bible School workforce at Pace Setters Assembly. Before your first Sunday, set up your account so you can take your class register.',
      `You will be asked for your phone number to confirm it is you. From then on you sign in with <strong>${input.phone}</strong> and the password you choose.`,
    ],
    action: { label: 'Claim your account', href: claimUrl() },
    postscript: `Your invitation expires in ${input.expiryDays} days. If it has expired, ask the Sunday Bible School administrator to send another.`,
  });
}

export function prepLinkEmail(input: {
  to: string;
  fullName: string;
  sessionDate: string;
  isAlwaysRemote: boolean;
}): EmailMessage {
  const reason = input.isAlwaysRemote
    ? 'You are approved to attend prep online every week.'
    : 'You used a free Thursday for this week, so you can join online.';

  return compose({
    to: input.to,
    subject: `Prep class link for ${input.sessionDate}`,
    eyebrow: 'Thursday preparatory class',
    paragraphs: [
      `Dear ${input.fullName},`,
      reason,
      'You can also open the app and use the join button — either works, so a missing email never keeps you out.',
      'The room opens shortly before the session starts.',
    ],
    action: { label: 'Join the prep class', href: prepJoinUrl() },
  });
}

/**
 * Takes a finished URL rather than a token: the recovery link is minted by Supabase Auth, which
 * owns the token. We carry it, we do not issue it.
 */
export function passwordResetEmail(input: { to: string; actionUrl: string }): EmailMessage {
  return compose({
    to: input.to,
    subject: 'Reset your Sunday Bible School password',
    eyebrow: 'Password reset',
    paragraphs: [
      'Open the link below to choose a new password. It expires in one hour.',
      'If you did not ask for this, you can ignore this message — your password stays as it is.',
    ],
    action: { label: 'Choose a new password', href: input.actionUrl },
    postscript: 'Remember you sign in with your phone number, not this email address.',
  });
}

/**
 * A pass request that was approved.
 *
 * The link goes to the prep room rather than a confirmation page: the useful thing to do with this
 * news on Thursday is join, and the room re-checks eligibility anyway.
 */
export function passApprovedEmail(input: {
  to: string;
  fullName: string;
  sessionDate: string;
}): EmailMessage {
  return compose({
    to: input.to,
    subject: `You can join prep online on ${input.sessionDate}`,
    eyebrow: 'Online prep approved',
    paragraphs: [
      `Dear ${input.fullName},`,
      `Your request to attend the preparatory class online on <strong>${input.sessionDate}</strong> has been approved.`,
      'Join from the app on the day. Stay at least 20 minutes for your attendance to be recorded.',
    ],
    action: { label: 'Open the prep room', href: prepJoinUrl() },
  });
}

/**
 * A pass request that was declined.
 *
 * Says plainly that they are expected in person, because the alternative — silence, or a refusal
 * with no consequence stated — leaves someone unsure whether to travel on Thursday. The reason is
 * included when one was given and omitted rather than padded when it was not.
 */
export function passDeclinedEmail(input: {
  to: string;
  fullName: string;
  sessionDate: string;
  reason?: string | null;
}): EmailMessage {
  const reason = input.reason?.trim() ?? '';

  return compose({
    to: input.to,
    subject: `Your online prep request for ${input.sessionDate}`,
    eyebrow: 'Online prep not approved',
    paragraphs: [
      `Dear ${input.fullName},`,
      `Your request to attend the preparatory class online on <strong>${input.sessionDate}</strong> was not approved this week.`,
      ...(reason === '' ? [] : [`The reason given was: ${reason}`]),
      'You are expected at the class in person. If that is not possible, speak to the Sunday Bible School administrator before Thursday.',
    ],
  });
}
