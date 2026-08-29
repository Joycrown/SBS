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
 * Outside production, `DEV_EMAIL_OVERRIDE` redirects every message to one inbox instead of dropping
 * it. That makes a staging invitation or password reset testable end to end without weakening the
 * allowlist, which exists so a staging run cannot reach a real worker.
 *
 * Null means send nowhere — the recipient is neither allowlisted nor redirected.
 */
export function routeRecipient(
  address: string,
  production: boolean,
  override: string | undefined,
): string | null {
  if (production) return address;

  const redirect = override?.trim() ?? '';
  if (redirect !== '') return redirect;

  return isSendable(address, false) ? address : null;
}

/** The environment-reading edge, kept apart so the rule above stays testable. */
export function resolveRecipient(address: string): string | null {
  return routeRecipient(address, isProduction(), serverEnv().DEV_EMAIL_OVERRIDE);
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

/**
 * Building a link needs only the app's own address. Kept apart from `emailConfig`, which also
 * demands the Resend key: composing a template must not require the means to send it, or no
 * template could be previewed or tested without production credentials.
 */
function linkBase(): string {
  return required('Building an email link', 'APP_URL', serverEnv().APP_URL);
}

/**
 * No token in the link: the claim flow authenticates by the phone number on the invited person's
 * own record, so the URL carries nothing secret and cannot leak an account by being forwarded.
 */
export function claimUrl(): string {
  return `${linkBase()}/claim`;
}

/**
 * No token either. The room sits behind the session, and `/api/livekit/token` re-checks eligibility
 * before minting a join token, so a forwarded link gets an ineligible reader no further than a
 * sign-in page. DECISIONS.md wants email to be a convenience, never the thing that grants entry.
 */
export function prepJoinUrl(): string {
  return `${linkBase()}/me/prep/room`;
}

// No passwordResetUrl: Supabase Auth mints the recovery link, so we never build one.
