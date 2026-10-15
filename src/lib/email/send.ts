import { emailConfig, resolveRecipient } from './config';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type SendOutcome =
  | { status: 'sent'; id: string }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; reason: string };

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

/**
 * Sends through Resend, refusing any recipient the current environment is not allowed to reach.
 * Callers get an outcome rather than an exception: a failed invitation must not abort an import
 * that has already written its rows.
 */
export async function sendEmail(message: EmailMessage): Promise<SendOutcome> {
  const recipient = resolveRecipient(message.to);
  if (recipient === null) {
    return {
      status: 'skipped',
      reason: `${message.to} is not on the allowlist for this environment. Set EMAIL_DELIVER_ALL=true to email real recipients, or DEV_EMAIL_OVERRIDE to receive it yourself instead.`,
    };
  }

  let config: ReturnType<typeof emailConfig>;
  try {
    config = emailConfig();
  } catch (error) {
    return {
      status: 'skipped',
      reason: error instanceof Error ? error.message : 'Email is not configured',
    };
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.from,
        to: [recipient],
        // Says who it was really for when redirected, so a test inbox full of letters addressed to
        // other people is still readable.
        subject:
          recipient === message.to ? message.subject : `[${message.to}] ${message.subject}`,
        html: message.html,
        text: message.text,
        ...(config.replyTo === undefined ? {} : { reply_to: config.replyTo }),
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      return { status: 'failed', reason: `Resend returned ${response.status}: ${detail}` };
    }

    const body = (await response.json()) as { id?: string };
    return { status: 'sent', id: body.id ?? 'unknown' };
  } catch (error) {
    return {
      status: 'failed',
      reason: error instanceof Error ? error.message : 'Could not reach Resend',
    };
  }
}
