import { weekdayName } from '@/lib/domain/calendar';
import { surnameRepeats } from '@/lib/domain/credentials';
import { googleCalendarUrl } from './calendar';
import { prepCalendarUrl, prepJoinUrl, signInUrl } from './config';
import { compose } from './layout';
import type { EmailMessage } from './send';
import { escapeHtml, greetingName, inWords } from './text';

/*
 * Transactional mail uses the same letterform as the pastoral letters, minus the signature: nobody
 * signs a password link. The eyebrow and the button carry what the signature would have.
 *
 * Unsigned, so these speak as "we", never "I" — there is no one at the foot of the letter for an
 * "I" to belong to.
 */

/** A worker as a letter addresses them. The surname is what lets `greetingName` find a first name. */
interface WorkerRecipient {
  to: string;
  fullName: string;
  surname?: string | null;
}

function salutation(worker: WorkerRecipient): string {
  return `Dear ${escapeHtml(greetingName(worker.fullName, worker.surname))},`;
}

/**
 * Tells a new worker their account exists and how to sign in.
 *
 * Replaces the claim letter. An account is created with a password already set — their surname — so
 * there is nothing to set up and no link to follow: the worker signs in and changes it.
 *
 * The surname is deliberately not printed. They know their own name, and an email that spells out a
 * working password keeps one indefinitely in an inbox that may be shared, forwarded or breached.
 */
export function accountReadyEmail(input: WorkerRecipient & { phone: string }): EmailMessage {
  return compose({
    to: input.to,
    subject: 'Welcome to the SBS workforce',
    eyebrow: 'Workforce account',
    paragraphs: [
      salutation(input),
      'Welcome to the Sunday Bible School workforce. We are glad to have you serving with us.',
      'Your SBS Portal account is now ready.',
      `You will sign in with the phone number registered for you on the workforce roster, <strong>${escapeHtml(input.phone)}</strong>. ${passwordSentence(input.surname)}`,
      'After you sign in, please change your password from <strong>Your account</strong>.',
      'If you have trouble signing in, the SBS administrator can help you confirm the surname currently attached to your record.',
      'Thank you for making yourself available to serve. May God strengthen you as you serve His people.',
    ],
    action: { label: 'Sign in', href: signInUrl() },
  });
}

/**
 * How their starting password is described — still without printing it.
 *
 * A surname shorter than six letters is written again until it is long enough, so those workers are
 * told the rule as well. The example is a stand-in, not their own surname, for the reason above.
 */
function passwordSentence(surname: string | null | undefined): string {
  const times = surnameRepeats(surname ?? '');
  if (times <= 1) return 'Your password is the surname recorded on that roster.';

  const written = times === 2 ? 'twice' : times === 3 ? 'three times' : `${times} times`;
  const example = times === 2 ? 'Ade becomes AdeAde' : 'Li becomes LiLiLi';
  return `Your password is the surname recorded on that roster, written ${written} with no space between, because a password must be at least six letters long — for example, ${example}.`;
}

/**
 * Why a worker may join prep online this week. Each gets its own words, because the wrong one tells
 * someone a free Thursday was spent when it was not.
 *
 * - `always_remote`: approved to attend online every week.
 * - `free_thursday`: spent one of the year's free Thursdays.
 * - `extra_pass`: an administrator granted a pass that left their allowance untouched.
 * - `combined`: the whole class is online this week, and no one's allowance is touched.
 */
export type PrepLinkReason = 'always_remote' | 'free_thursday' | 'extra_pass' | 'combined';

const CLOSE_TO_START =
  'You can also join from the SBS Portal. The room will open shortly before the class begins.';

/**
 * The link for this week's prep class.
 *
 * `allowance` is the school year's number of free Thursdays, which an administrator sets, so the
 * letter states the year's figure rather than assuming five.
 */
export function prepLinkEmail(
  input: WorkerRecipient & {
    sessionDate: string;
    /** The same Thursday as `YYYY-MM-DD`, for the calendar links. */
    sessionOn: string;
    reason: PrepLinkReason;
    allowance: number;
  },
): EmailMessage {
  const date = `<strong>${escapeHtml(input.sessionDate)}</strong>`;
  const freeThursdays = `${inWords(input.allowance)} free online Thursdays`;
  // Usually Thursday, but a Super Admin can add an online class on another day.
  const day = weekdayName(input.sessionOn);

  // Escaped: an href with a raw `&` is malformed HTML, and the Google link's query is full of them.
  const calendar = `Add it to your calendar for a reminder: <a href="${escapeHtml(googleCalendarUrl(input.sessionOn, prepJoinUrl()))}">Google Calendar</a> · <a href="${escapeHtml(prepCalendarUrl(input.sessionOn))}">iPhone or Outlook</a>.`;

  const copy: Record<PrepLinkReason, { subject: string; body: string[] }> = {
    always_remote: {
      subject: `Your ${day} prep link`,
      body: [
        `Here is your link for ${day}’s SBS preparatory class on ${date}.`,
        'You are scheduled to join the class online as an always-remote worker.',
        CLOSE_TO_START,
        calendar,
        'God bless you, and thank you for serving.',
      ],
    },
    free_thursday: {
      subject: `Your online prep link for ${day}`,
      body: [
        `You can join ${day}’s preparatory class online on ${date} using the link below.`,
        `This is one of your ${freeThursdays} for the school year.`,
        CLOSE_TO_START,
        calendar,
        'Have a blessed preparation.',
      ],
    },
    extra_pass: {
      subject: `Your online prep link for ${day}`,
      body: [
        `You can join ${day}’s preparatory class online on ${date} using the link below.`,
        CLOSE_TO_START,
        calendar,
        'Have a blessed preparation.',
      ],
    },
    combined: {
      subject: `${day} prep is online`,
      body: [
        `${day}’s SBS preparatory class on ${date} will be held online for everyone.`,
        // A year with no free Thursdays has none to spare, so there is nothing to reassure about.
        ...(input.allowance > 0
          ? [`This is a combined online session, so it does not use one of your ${freeThursdays}.`]
          : []),
        CLOSE_TO_START,
        calendar,
        'God bless you, and see you online.',
      ],
    },
  };

  const { subject, body } = copy[input.reason];

  return compose({
    to: input.to,
    subject,
    eyebrow: `${day} preparatory class`,
    paragraphs: [salutation(input), ...body],
    action: { label: 'Join the preparatory class', href: prepJoinUrl() },
  });
}

/**
 * Takes a finished URL rather than a token: the recovery link is minted by Supabase Auth, which
 * owns the token. We carry it, we do not issue it.
 */
export function passwordResetEmail(input: { to: string; actionUrl: string }): EmailMessage {
  return compose({
    to: input.to,
    subject: 'Reset your SBS Portal password',
    eyebrow: 'Password reset',
    paragraphs: [
      'You requested a password reset for your SBS Portal account.',
      'This link expires in <strong>one hour</strong>.',
      'If you did not request a password reset, you can safely ignore this email.',
    ],
    action: { label: 'Reset your password', href: input.actionUrl },
    postscript: 'When you sign in, use your phone number rather than your email address.',
  });
}

/**
 * A pass request that was approved.
 *
 * The link goes to the prep room rather than a confirmation page: the useful thing to do with this
 * news on Thursday is join, and the room re-checks eligibility anyway.
 */
export function passApprovedEmail(
  input: WorkerRecipient & { sessionDate: string },
): EmailMessage {
  return compose({
    to: input.to,
    subject: 'Your online prep request is approved',
    eyebrow: 'Online prep approved',
    paragraphs: [
      salutation(input),
      `Good news: you can join Thursday’s preparatory class online on ${escapeHtml(input.sessionDate)}.`,
      '<strong>Join from the SBS Portal on Thursday.</strong>',
      'One thing to remember: please stay for at least <strong>20 minutes</strong> for your attendance to count.',
      'You can also use the email link to join when the room opens shortly before the class begins.',
      'Thank you, and God bless you.',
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
export function passDeclinedEmail(
  input: WorkerRecipient & { sessionDate: string; reason?: string | null },
): EmailMessage {
  const reason = input.reason?.trim() ?? '';

  return compose({
    to: input.to,
    subject: 'About your Thursday prep request',
    eyebrow: 'Online prep not approved',
    paragraphs: [
      salutation(input),
      `We are sorry, but your request to join Thursday’s preparatory class online on <strong>${escapeHtml(input.sessionDate)}</strong> could not be approved this time.`,
      ...(reason === '' ? [] : [escapeHtml(reason)]),
      'You are expected to attend the class in person on Thursday. If you are unable to do so, please speak with the SBS administrator before Thursday so they can advise you.',
      'Thank you for understanding, and thank you for continuing to serve.',
      'God bless you.',
    ],
  });
}

/**
 * Sent when a worker spends the last of the year's free Thursdays, so that the next Thursday they
 * cannot travel for is not a surprise. Sent by `workforce-letters` after that Thursday.
 */
export function lastFreeThursdayEmail(
  input: WorkerRecipient & { allowance: number },
): EmailMessage {
  const all =
    input.allowance === 1
      ? 'your one free online Thursday'
      : `all ${inWords(input.allowance)} of your free online Thursdays`;

  return compose({
    to: input.to,
    subject: 'Your free online Thursdays are now used',
    eyebrow: 'Free Thursdays',
    paragraphs: [
      salutation(input),
      `You have now used ${all} for this school year.`,
      'From this point forward, Thursday preparatory classes should be attended in person unless another arrangement has been made with the SBS administrator.',
      'We wanted you to know now so that there is no surprise when the next Thursday comes.',
      'Thank you for serving with us, and God bless you.',
    ],
  });
}
