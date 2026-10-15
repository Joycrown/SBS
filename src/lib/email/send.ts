import { emailConfig, resolveRecipient, type EmailConfig } from './config';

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
const RESEND_BATCH_ENDPOINT = 'https://api.resend.com/emails/batch';
/** The most emails Resend accepts in one batch request. */
const BATCH_SIZE = 100;
/** Tries per request before a rate-limited send is reported as failed. */
const MAX_ATTEMPTS = 4;

/**
 * Posts to Resend, waiting out its rate limit rather than failing on it.
 *
 * Resend allows 10 requests a second (`ratelimit-policy: 10;w=1`). An import that sent 37
 * invitations at once had the first 10 accepted and the other 27 refused with a 429 — every one of
 * which would have gone through a second later. So a 429 waits for the window Resend names and
 * tries again.
 */
async function postToResend(url: string, apiKey: string, body: unknown): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (response.status !== 429 || attempt === MAX_ATTEMPTS) return response;

    const named = Number(
      response.headers.get('retry-after') ?? response.headers.get('ratelimit-reset'),
    );
    // At least a second, which is Resend's whole window; a little more each try, so callers
    // retrying together do not all land on the same instant again.
    const waitSeconds = (Number.isFinite(named) && named > 0 ? named : 1) + (attempt - 1) * 0.5;
    await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
  }
}

/** The body Resend expects for one message, or the reason it will not be sent here. */
function payloadFor(
  message: EmailMessage,
  config: EmailConfig,
): { payload: Record<string, unknown> } | { skipped: string } {
  const recipient = resolveRecipient(message.to);
  if (recipient === null) {
    return {
      skipped: `${message.to} is not on the allowlist for this environment. Set EMAIL_DELIVER_ALL=true to email real recipients, or DEV_EMAIL_OVERRIDE to receive it yourself instead.`,
    };
  }

  return {
    payload: {
      from: config.from,
      to: [recipient],
      // Says who it was really for when redirected, so a test inbox full of letters addressed to
      // other people is still readable.
      subject: recipient === message.to ? message.subject : `[${message.to}] ${message.subject}`,
      html: message.html,
      text: message.text,
      ...(config.replyTo === undefined ? {} : { reply_to: config.replyTo }),
    },
  };
}

function configOrReason(): EmailConfig | string {
  try {
    return emailConfig();
  } catch (error) {
    return error instanceof Error ? error.message : 'Email is not configured';
  }
}

/**
 * Sends through Resend, refusing any recipient the current environment is not allowed to reach.
 * Callers get an outcome rather than an exception: a failed invitation must not abort an import
 * that has already written its rows.
 */
export async function sendEmail(message: EmailMessage): Promise<SendOutcome> {
  const config = configOrReason();
  if (typeof config === 'string') return { status: 'skipped', reason: config };

  const prepared = payloadFor(message, config);
  if ('skipped' in prepared) return { status: 'skipped', reason: prepared.skipped };

  try {
    const response = await postToResend(RESEND_ENDPOINT, config.apiKey, prepared.payload);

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

/**
 * Sends many at once, through Resend's batch endpoint: up to 100 emails in a single request.
 *
 * For anything addressed to more than a handful of people — an import's invitations, the weekly
 * prep links. Sending those one request each, all at once, is what ran into the rate limit. Outcomes
 * come back in the order the messages were given.
 *
 * Resend refuses a whole batch if any one message in it is malformed, so a batch that fails for a
 * reason other than the rate limit is sent again one message at a time: one bad address then costs
 * only its own letter.
 */
export async function sendEmails(messages: readonly EmailMessage[]): Promise<SendOutcome[]> {
  const config = configOrReason();
  if (typeof config === 'string') {
    return messages.map((): SendOutcome => ({ status: 'skipped', reason: config }));
  }

  const outcomes: SendOutcome[] = new Array<SendOutcome>(messages.length);
  const sendable: Array<{ index: number; payload: Record<string, unknown> }> = [];

  messages.forEach((message, index) => {
    const prepared = payloadFor(message, config);
    if ('skipped' in prepared) outcomes[index] = { status: 'skipped', reason: prepared.skipped };
    else sendable.push({ index, payload: prepared.payload });
  });

  for (let start = 0; start < sendable.length; start += BATCH_SIZE) {
    const chunk = sendable.slice(start, start + BATCH_SIZE);

    try {
      const response = await postToResend(
        RESEND_BATCH_ENDPOINT,
        config.apiKey,
        chunk.map((entry) => entry.payload),
      );

      if (response.ok) {
        const body = (await response.json()) as { data?: Array<{ id?: string }> };
        chunk.forEach((entry, position) => {
          outcomes[entry.index] = { status: 'sent', id: body.data?.[position]?.id ?? 'unknown' };
        });
        continue;
      }

      if (response.status === 429) {
        const detail = await response.text();
        for (const entry of chunk) {
          outcomes[entry.index] = { status: 'failed', reason: `Resend returned 429: ${detail}` };
        }
        continue;
      }
    } catch {
      // Falls through to sending them one at a time.
    }

    // The batch was refused as a whole; find out which ones were actually the problem.
    for (const entry of chunk) {
      outcomes[entry.index] = await sendEmail(messages[entry.index]!);
    }
  }

  return outcomes;
}
