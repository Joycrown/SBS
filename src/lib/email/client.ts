export interface InvitationSendResult {
  sent: number;
  skipped: Array<{ email: string; reason: string }>;
  failed: Array<{ email: string; reason: string }>;
}

/**
 * Asks the server to deliver invitations for profiles that already exist.
 *
 * Separate from creating them on purpose: the people are on the workforce either way, and a screen
 * must not report failure — or worse, unwind the import — because a mail server was briefly down.
 */
export async function sendInvitations(
  profileIds: readonly string[],
): Promise<InvitationSendResult> {
  const response = await fetch('/api/invitations/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileIds }),
  });

  if (!response.ok) {
    return {
      sent: 0,
      skipped: [],
      failed: profileIds.map((id) => ({ email: id, reason: `HTTP ${response.status}` })),
    };
  }

  return (await response.json()) as InvitationSendResult;
}

/** Phrases the outcome for a toast, or null when everything went out as expected. */
export function describeSendGap(result: InvitationSendResult): string | null {
  const undelivered = result.skipped.length + result.failed.length;
  if (undelivered === 0) return null;

  if (result.sent === 0) {
    return undelivered === 1
      ? 'The invitation could not be emailed. Resend it from the invitations list.'
      : `None of the ${undelivered} invitations could be emailed. Resend them from the invitations list.`;
  }

  return `${undelivered} of ${result.sent + undelivered} invitations could not be emailed. Resend them from the invitations list.`;
}

/**
 * Welcomes a newly enrolled former visitor into their class.
 *
 * Never throws, and is not awaited by the screens that call it. The enrolment is saved either way,
 * and the Sunday job sends any welcome this call did not deliver.
 */
export async function notifyClassWelcome(studentId: string): Promise<void> {
  try {
    await fetch('/api/students/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId }),
    });
  } catch {
    // Nothing to tell the teacher: the Sunday job is the fallback, not them.
  }
}

/**
 * Tells the requester what was decided.
 *
 * Never throws. The decision is already saved by the time this runs, so a mail failure must not
 * surface as though the approval itself had failed — it is reported separately, or not at all.
 */
export async function notifyPassDecision(input: {
  /**
   * The worker and the Thursday, rather than the request.
   *
   * Declining deletes the request row, so identifying the letter by it meant a decline could never
   * be emailed — and it forced the send to happen before the decision was saved. These two outlive
   * the decision, so the order no longer matters.
   */
  profileId: string;
  prepSessionId: string;
  approved: boolean;
  reason?: string | null;
}): Promise<'sent' | 'skipped' | 'failed'> {
  try {
    const response = await fetch('/api/pass-requests/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });

    if (!response.ok) return 'failed';

    const body = (await response.json()) as { status?: string };
    return body.status === 'sent' ? 'sent' : body.status === 'skipped' ? 'skipped' : 'failed';
  } catch {
    return 'failed';
  }
}
