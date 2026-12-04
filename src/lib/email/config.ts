import { isProduction, required, serverEnv } from '@/lib/config/env';

export interface EmailConfig {
  apiKey: string;
  from: string;
  replyTo: string | undefined;
  appUrl: string;
}

export function emailConfig(): EmailConfig {
  const server = serverEnv();
  const feature = 'Sending email';

  return {
    apiKey: required(feature, 'RESEND_API_KEY', server.RESEND_API_KEY),
    from: required(feature, 'EMAIL_FROM', server.EMAIL_FROM),
    replyTo: server.EMAIL_REPLY_TO,
    appUrl: required(feature, 'APP_URL', server.APP_URL),
  };
}

/**
 * Outside production, mail is only allowed to addresses on an explicit allowlist. An invitation
 * names a real worker and carries a claim link, so a staging run must not reach them.
 */
const STAGING_ALLOWLIST = /@(example\.org|example\.com|test\.local|gofamintpsakure\.org)$/i;

/** Pure so it can be tested without touching the environment. */
export function isSendable(address: string, production: boolean): boolean {
  if (production) return true;
  return STAGING_ALLOWLIST.test(address.trim());
}

/**
 * Where a message should actually go.
 *
 * Outside production, in order:
 * - `DEV_EMAIL_OVERRIDE` redirects every message to one inbox instead of dropping it, which makes a
 *   staging invitation or reset testable end to end without reaching anyone else.
 * - `EMAIL_DELIVER_ALL` sends to the real recipient, for testing with real people who need their
 *   own letters. A deliberate switch, because the scheduled jobs reach them too.
 * - Otherwise only the allowlist, so a staging run cannot reach a real worker by accident.
 *
 * Null means send nowhere — the recipient is neither allowlisted nor redirected.
 */
export function routeRecipient(
  address: string,
  production: boolean,
  override: string | undefined,
  deliverAll = false,
): string | null {
  if (production) return address;

  const redirect = override?.trim() ?? '';
  if (redirect !== '') return redirect;

  if (deliverAll) return address;

  return isSendable(address, false) ? address : null;
}

/** The environment-reading edge, kept apart so the rule above stays testable. */
export function resolveRecipient(address: string): string | null {
  const server = serverEnv();
  return routeRecipient(
    address,
    isProduction(),
    server.DEV_EMAIL_OVERRIDE,
    server.EMAIL_DELIVER_ALL === 'true',
  );
}

export function canSendTo(address: string): boolean {
  return resolveRecipient(address) !== null;
}

/**
 * Absolute, because an email has no origin to resolve against. Null when APP_URL is unset — a
 * preview or a test should still render, just without the masthead.
 */
export function brandLogoUrl(): string | null {
  const appUrl = serverEnv().APP_URL;
  return appUrl === undefined ? null : `${appUrl}/images/GofamintLogo.png`;
}

/** A local address, which nobody outside this machine can open. */
export function isLocalUrl(value: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(value.trim());
}

/**
 * Building a link needs only the app's own address. Kept apart from `emailConfig`, which also
 * demands the Resend key: composing a template must not require the means to send it, or no
 * template could be previewed or tested without production credentials.
 *
 * Refuses a localhost address in production. `APP_URL` copied from another environment is an easy
 * mistake and a silent one: the invitation, the reset and the prep link all arrive pointing at a
 * machine the reader does not have, and nothing in the app looks broken until someone clicks.
 */
function linkBase(): string {
  // Trailing slash stripped so a link never comes out with a doubled one. No environment check
  // here: reading the public env would make every template untestable, which is the split the
  // comment above exists to protect.
  return required('Building an email link', 'APP_URL', serverEnv().APP_URL).replace(/\/+$/, '');
}

/**
 * The sign-in page. No token, and nothing secret: the letter tells a worker their account exists
 * and that their password is their surname, so a forwarded link gets a reader no further than a
 * form they cannot fill in.
 */
export function signInUrl(): string {
  return `${linkBase()}/login`;
}

/**
 * No token either. The room sits behind the session, and `/api/livekit/token` re-checks eligibility
 * before minting a join token, so a forwarded link gets an ineligible reader no further than a
 * sign-in page. DECISIONS.md wants email to be a convenience, never the thing that grants entry.
 */
export function prepJoinUrl(): string {
  return `${linkBase()}/me/prep/room`;
}

/**
 * A Thursday's class as an `.ics` file, for a phone or mail app that does not use Google Calendar.
 * Nothing secret in it either — a date, a time and the room's address — so it needs no sign-in.
 */
export function prepCalendarUrl(on: string): string {
  return `${linkBase()}/api/prep/calendar?date=${encodeURIComponent(on)}`;
}

// No passwordResetUrl: Supabase Auth mints the recovery link, so we never build one.
