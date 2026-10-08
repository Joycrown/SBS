import { serviceClient } from '@/lib/supabase/clients';
import { embedded, unwrap, type Client } from '@/lib/supabase/typed';
import { cronRefusal, isAuthorisedCron } from '@/lib/cron/auth';
import { addDays, formatDate } from '@/lib/domain/calendar';
import { today } from '@/lib/domain/clock';
import {
  claimAndSend,
  emptyTally,
  hasAddress,
  sendClassWelcome,
  type LetterTally,
} from '@/lib/email/letters';
import { visitorFollowUpLetter, visitorWelcomeLetter } from '@/lib/email/pastoral';
import { greetingName } from '@/lib/email/text';

/**
 * A first visit is welcomed if it was within this many days: this Sunday's guests, and last
 * Sunday's too, so a run the scheduler skipped is caught up a week late rather than never.
 */
const WELCOME_WINDOW_DAYS = 13;

/**
 * A visitor first seen between these many days ago who has not been back hears from us once. Two
 * weeks gives them two Sundays to return on their own; the window is two runs wide for the same
 * reason as the welcome's, and the claim keeps the second run from writing again.
 */
const FOLLOW_UP_AFTER_DAYS = 14;
const FOLLOW_UP_UNTIL_DAYS = 27;

/** Conversions whose welcome the teacher's screen may have failed to send. */
const CLASS_WELCOME_WINDOW_DAYS = 14;

/**
 * Sunday evening: the Pastor's letters to visitors.
 *
 * Scheduled for 16:00 UTC (17:00 Lagos) on Sunday — after the 10:15 register close, so the day's
 * guests are recorded, and on the day itself, while the visit is still fresh. The schedule lives in
 * `vercel.json`, which cannot hold a comment, and beside the Netlify wrapper.
 *
 * Three letters, each written at most once per visitor:
 * - a welcome after their first Sunday;
 * - one follow-up two or three weeks later if they have not come back — never a series;
 * - a welcome into their class once enrolled, for any the teacher's screen did not deliver.
 *
 * Visitors without an email address are passed over; many give only a phone number.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request)) return cronRefusal();

  const client = serviceClient() as Client;
  const on = today();

  const welcomes = await sendWelcomes(client, on);
  const followUps = await sendFollowUps(client, on);
  const classWelcomes = await sendMissedClassWelcomes(client, on);

  return Response.json({ on, welcomes, followUps, classWelcomes });
}

interface VisitorRow {
  id: string;
  full_name: string;
  email: string | null;
  invited_by: string | null;
  first_seen_on: string;
  classes: { name: string };
}

async function sendWelcomes(client: Client, on: string): Promise<LetterTally> {
  const tally = emptyTally();

  const rows = unwrap(
    await client
      .from('visitors')
      .select('id, full_name, email, invited_by, first_seen_on, classes!inner(name)')
      .gte('first_seen_on', addDays(on, -WELCOME_WINDOW_DAYS))
      .lte('first_seen_on', on)
      // Someone already enrolled gets the class welcome instead.
      .is('converted_student_id', null),
    'Loading recent visitors',
  );

  for (const raw of rows) {
    const visitor = embedded<VisitorRow>(raw);
    const to = visitor.email;
    if (!hasAddress(to)) continue;

    await claimAndSend(
      client.from('visitor_letters').insert({ visitor_id: visitor.id, kind: 'welcome' }),
      () =>
        visitorWelcomeLetter({
          to,
          // Visitors are recorded with a full name only, so that is what they are greeted by.
          firstName: greetingName(visitor.full_name),
          className: visitor.classes.name,
          visitDate: formatDate(visitor.first_seen_on),
          invitedBy: visitor.invited_by,
        }),
      tally,
      `Visitor welcome to ${to}`,
    );
  }

  return tally;
}

interface VisitorMark {
  visitor_id: string;
  class_sessions: { session_date: string };
}

async function sendFollowUps(client: Client, on: string): Promise<LetterTally> {
  const tally = emptyTally();

  const visitors = unwrap(
    await client
      .from('visitors')
      .select('id, full_name, email, first_seen_on')
      .gte('first_seen_on', addDays(on, -FOLLOW_UP_UNTIL_DAYS))
      .lte('first_seen_on', addDays(on, -FOLLOW_UP_AFTER_DAYS))
      .is('converted_student_id', null),
    'Loading visitors due a follow-up',
  ).filter((visitor) => hasAddress(visitor.email));

  if (visitors.length === 0) return tally;

  // Any Sunday they were marked as attending after the first counts as coming back.
  const marks = unwrap(
    await client
      .from('visitor_attendance')
      .select('visitor_id, class_sessions!inner(session_date)')
      .in(
        'visitor_id',
        visitors.map((visitor) => visitor.id),
      )
      .neq('attendance', 'absent'),
    'Loading visitor attendance',
  );

  const firstSeen = new Map(visitors.map((visitor) => [visitor.id, visitor.first_seen_on]));
  const returned = new Set(
    marks
      .map((raw) => embedded<VisitorMark>(raw))
      .filter((mark) => {
        const first = firstSeen.get(mark.visitor_id) ?? '';
        return mark.class_sessions.session_date > first;
      })
      .map((mark) => mark.visitor_id),
  );

  for (const visitor of visitors) {
    if (returned.has(visitor.id)) continue;
    const to = visitor.email as string;

    await claimAndSend(
      client.from('visitor_letters').insert({ visitor_id: visitor.id, kind: 'follow_up' }),
      () => visitorFollowUpLetter({ to, firstName: greetingName(visitor.full_name) }),
      tally,
      `Visitor follow-up to ${to}`,
    );
  }

  return tally;
}

async function sendMissedClassWelcomes(client: Client, on: string): Promise<LetterTally> {
  const tally = emptyTally();

  const students = unwrap(
    await client
      .from('students')
      .select('id, email')
      .not('converted_from_visitor_id', 'is', null)
      .gte('created_at', `${addDays(on, -CLASS_WELCOME_WINDOW_DAYS)}T00:00:00Z`),
    'Loading recently enrolled visitors',
  );

  for (const student of students) {
    if (!hasAddress(student.email)) continue;
    // Claims as it sends, so one the teacher's screen already delivered is found written and skipped.
    await sendClassWelcome(client, student.id, tally);
  }

  return tally;
}
