import { serviceClient } from '@/lib/supabase/clients';
import { unwrap, type Client } from '@/lib/supabase/typed';
import { getActiveSchoolYear } from '@/lib/data/supabase/core';
import { cronRefusal, isAuthorisedCron } from '@/lib/cron/auth';
import { formatDate } from '@/lib/domain/calendar';
// today(), not the TODAY constant: that is evaluated once at module load, which goes stale in a
// server process that outlives a single day.
import { today } from '@/lib/domain/clock';
import { sendEmails } from '@/lib/email/send';
import { prepLinkEmail, type PrepLinkReason } from '@/lib/email/transactional';

/**
 * The afternoon of a prep class: sends the join link for that evening's class.
 *
 * Scheduled for 15:00 UTC — 16:00 in Lagos — every day, and sends only on a day that has a class.
 * That is usually Thursday, but a Super Admin can add an online class on a Friday or a Saturday, or
 * take a Thursday off; a Thursday-only schedule would miss the first and email about the second.
 * Six of the seven runs find nothing and stop after one query. The schedule lives in `vercel.json`,
 * which cannot hold a comment; on Netlify it was declared beside the code, so this note replaces
 * that.
 *
 * After 15:00 Lagos on purpose. That is when requests and grants close (`GRANT_CUTOFF_HOUR_LAGOS`),
 * so by now the list of who is attending online is final: everyone approved that day gets the link
 * too, which a Wednesday-morning send missed. And it arrives hours rather than a day before the
 * class, near the top of the inbox when it is needed.
 *
 * DECISIONS.md sends it only to those who may attend online — always-remote workers, anyone who
 * consumed a pass, and everyone when the session is combined. The email is a convenience; the
 * in-app join button is the primary entry point, so a failure here delays nobody.
 *
 * Deliberately not idempotent, unlike the absence letters, which claim a row before sending. Vercel
 * documents cron delivery as best-effort and says the same schedule may occasionally be invoked
 * twice, so a duplicate run would send this link a second time. Accepted rather than guarded: the
 * letter carries no token and grants nothing — the room re-checks eligibility on entry — so the
 * cost of a repeat is one redundant email, and a guard that suppressed a *legitimate* resend would
 * be the worse failure.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request)) return cronRefusal();

  const client = serviceClient() as Client;

  const year = await getActiveSchoolYear(client);
  if (year === null) return Response.json({ skipped: 'No active school year' });

  // Today's class only. Asking for the next one, as this did when it ran on Thursdays alone, would
  // now send on Monday about Thursday — and getNextPrepSession falls back to the last past class
  // once the year is done, which would email the workforce about a Thursday long gone.
  const todays = unwrap(
    await client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', year.id)
      .eq('session_date', today())
      .limit(1),
    'Loading today’s prep session',
  );

  const session = todays[0];
  if (session === undefined) return Response.json({ skipped: 'No prep class today' });

  const recipients = await eligibleRecipients(client, session.id, session.mode);
  if (recipients.length === 0) {
    return Response.json({ sessionDate: session.session_date, sent: 0, recipients: 0 });
  }

  const sessionDate = formatDate(session.session_date);

  // One batch rather than one request each, so a busy Thursday stays inside Resend's rate limit.
  const sent = await sendEmails(
    recipients.map((person) =>
      prepLinkEmail({
        to: person.email,
        fullName: person.fullName,
        surname: person.surname,
        sessionDate,
        sessionOn: session.session_date,
        reason: person.reason,
        allowance: year.freeThursdayAllowance,
      }),
    ),
  );
  const outcomes = recipients.map((person, index) => ({
    email: person.email,
    ...(sent[index] ?? { status: 'failed' as const, reason: 'No outcome returned' }),
  }));

  const failed = outcomes.filter((row) => row.status === 'failed');
  // Logged, not thrown: one bad address must not stop the rest of the workforce being told.
  for (const row of failed) {
    console.error(`Prep link not sent to ${row.email}: ${row.reason}`);
  }

  return Response.json({
    sessionDate: session.session_date,
    recipients: recipients.length,
    sent: outcomes.filter((row) => row.status === 'sent').length,
    skipped: outcomes.filter((row) => row.status === 'skipped').length,
    failed: failed.length,
  });
}

interface Recipient {
  email: string;
  fullName: string;
  surname: string | null;
  reason: PrepLinkReason;
}

/**
 * The same rule `getPrepRoomAccess` applies when someone actually joins: always-remote, an approved
 * pass for this week, or a combined session the whole workforce attends online.
 *
 * Approved means granted or consumed. A request still awaiting a decision is a row in the same
 * table, and emailing its owner a link the room would then refuse is worse than sending nothing.
 */
async function eligibleRecipients(
  client: Client,
  prepSessionId: string,
  mode: string,
): Promise<Recipient[]> {
  const profiles = unwrap(
    await client
      .from('profiles')
      .select('id, full_name, surname, email, is_always_remote')
      .eq('is_active', true),
    'Loading the workforce',
  );

  const passes: { profile_id: string; consumed_allowance: boolean }[] =
    mode === 'combined'
      ? []
      : unwrap(
          await client
            .from('pass_requests')
            .select('profile_id, consumed_allowance')
            .eq('prep_session_id', prepSessionId)
            .in('status', ['granted', 'consumed']),
          'Loading this week’s passes',
        );

  const spentAllowance = new Map(passes.map((row) => [row.profile_id, row.consumed_allowance]));

  return profiles.flatMap((profile) => {
    const reason = linkReason(profile.is_always_remote, mode, spentAllowance.get(profile.id));

    return reason === null
      ? []
      : [{ email: profile.email, fullName: profile.full_name, surname: profile.surname, reason }];
  });
}

/**
 * Why someone may join online, which decides what the letter tells them about their free Thursdays.
 * Null for anyone with no reason to: they are expected in the room.
 */
function linkReason(
  isAlwaysRemote: boolean,
  mode: string,
  consumedAllowance: boolean | undefined,
): PrepLinkReason | null {
  if (isAlwaysRemote) return 'always_remote';
  if (mode === 'combined') return 'combined';
  if (consumedAllowance === undefined) return null;

  return consumedAllowance ? 'free_thursday' : 'extra_pass';
}
