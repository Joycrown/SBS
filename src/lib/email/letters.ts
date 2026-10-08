import { embedded, type Client } from '@/lib/supabase/typed';
import { classWelcomeLetter } from './pastoral';
import { sendEmail, type EmailMessage, type SendOutcome } from './send';
import { greetingName } from './text';

/*
 * Sending for letters that must never go twice, shared by the scheduled jobs and the routes that
 * send on an event. Each letter is claimed — a row inserted under a unique key — before it is sent,
 * so a rerun, a retry, or the event and the scheduler racing each other cannot write it again.
 *
 * Service-role clients only. The claim tables have no insert policy: a letter is sent by the church,
 * never by a screen.
 */

/** What became of one letter: sent or not, or never attempted because it had already been written. */
export type LetterOutcome = SendOutcome | { status: 'already_written' };

/** Counts for a job's response, which is all a scheduled run leaves behind to read. */
export interface LetterTally {
  written: number;
  sent: number;
  undelivered: number;
}

export function emptyTally(): LetterTally {
  return { written: 0, sent: 0, undelivered: 0 };
}

/** Postgres's unique-violation code: the letter was claimed before, by this job or another. */
const ALREADY_CLAIMED = '23505';

/**
 * Claims, then sends. The claim is the whole of the idempotency: an insert refused by the unique
 * key means someone has already written this letter, and nothing is sent.
 *
 * Any other refusal is reported rather than read as "already written". A missing table — the
 * migration not yet applied — would otherwise skip every letter in silence.
 *
 * A failed send keeps its claim. A bounced letter still counts as written, because the alternative
 * is retrying every run against an address that will never answer.
 */
export async function claimAndSend(
  claim: PromiseLike<{ error: { code?: string; message: string } | null }>,
  compose: () => EmailMessage,
  tally: LetterTally,
  label: string,
): Promise<LetterOutcome> {
  const { error } = await claim;
  if (error !== null) {
    if (error.code === ALREADY_CLAIMED) return { status: 'already_written' };

    tally.undelivered += 1;
    console.error(`${label} not claimed — ${error.message}`);
    return { status: 'failed', reason: error.message };
  }

  tally.written += 1;
  const outcome = await sendEmail(compose());

  if (outcome.status === 'sent') {
    tally.sent += 1;
  } else {
    tally.undelivered += 1;
    // Logged, not thrown: one bad address must not stop the rest of the run.
    console.error(`${label} not sent — ${outcome.reason}`);
  }

  return outcome;
}

/** True for an address worth writing to; a visitor or student may have left it blank. */
export function hasAddress(email: string | null | undefined): email is string {
  return email !== null && email !== undefined && email.trim() !== '';
}

interface ConvertedStudent {
  full_name: string;
  email: string | null;
  converted_from_visitor_id: string | null;
  enrollments: Array<{ ended_on: string | null; classes: { name: string } | null }>;
}

/**
 * Welcomes a visitor who has just been enrolled into their class.
 *
 * Called the moment a teacher converts them, and again by the Sunday job for any welcome that call
 * did not deliver — a teacher on a weak connection may never reach the server. Whichever claims the
 * letter first sends it; the other finds it written.
 */
export async function sendClassWelcome(
  client: Client,
  studentId: string,
  tally: LetterTally = emptyTally(),
): Promise<LetterOutcome> {
  const { data, error } = await client
    .from('students')
    .select('full_name, email, converted_from_visitor_id, enrollments(ended_on, classes(name))')
    .eq('id', studentId)
    .maybeSingle();

  if (error !== null) return { status: 'failed', reason: error.message };
  if (data === null) return { status: 'skipped', reason: 'No such student.' };

  const student = embedded<ConvertedStudent>(data);

  // Only a former visitor is welcomed this way; a student enrolled directly was never a guest.
  if (student.converted_from_visitor_id === null) {
    return { status: 'skipped', reason: 'Not enrolled from a visitor.' };
  }
  if (!hasAddress(student.email)) return { status: 'skipped', reason: 'No email address.' };

  // The enrolment still open is the class they joined; the most recent one otherwise.
  const enrolment =
    student.enrollments.find((row) => row.ended_on === null) ?? student.enrollments[0];
  const className = enrolment?.classes?.name;
  if (className === undefined) return { status: 'skipped', reason: 'Not enrolled in a class.' };

  const visitorId = student.converted_from_visitor_id;
  const to = student.email;

  return claimAndSend(
    client.from('visitor_letters').insert({ visitor_id: visitorId, kind: 'class_welcome' }),
    () =>
      classWelcomeLetter({
        to,
        // Students have no surname of their own on record, so the full name, which is never wrong.
        firstName: greetingName(student.full_name),
        className,
      }),
    tally,
    `Class welcome to ${to}`,
  );
}
