import { prepJoinUrl, signInUrl } from './config';
import { compose } from './layout';
import type { EmailMessage } from './send';

/*
 * Transactional mail uses the same letterform as the pastoral letters, minus the signature: nobody
 * signs a password link. The eyebrow and the button carry what the signature would have.
 */

/**
 * Tells a new worker their account exists and how to sign in.
 *
 * Replaces the claim letter. An account is created with a password already set — their surname — so
 * there is nothing to set up and no link to follow: the worker signs in and changes it.
 *
 * The surname is deliberately not printed. They know their own name, and an email that spells out a
 * working password keeps one indefinitely in an inbox that may be shared, forwarded or breached.
 */
export function accountReadyEmail(input: {
  to: string;
  fullName: string;
  phone: string;
}): EmailMessage {
  return compose({
    to: input.to,
    subject: 'Your Sunday Bible School account',
    eyebrow: 'Workforce account',
    paragraphs: [
      `Dear ${input.fullName},`,
      'You have been added to the Sunday Bible School workforce at Pace Setters Assembly. Your account is ready — there is nothing to set up.',
      `Sign in with your phone number, <strong>${input.phone}</strong>. Your password is your surname, spelled as it appears on the roster.`,
      'Change it to something only you know once you are in, from Your account.',
    ],
    action: { label: 'Sign in', href: signInUrl() },
    postscript:
      'If your password does not work, ask the Sunday Bible School administrator — they can tell you the surname your record was created under.',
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
