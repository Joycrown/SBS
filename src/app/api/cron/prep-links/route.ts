import { serviceClient } from '@/lib/supabase/clients';
import { unwrap, type Client } from '@/lib/supabase/typed';
import { getActiveSchoolYear } from '@/lib/data/supabase/core';
import { cronRefusal, isAuthorisedCron } from '@/lib/cron/auth';
import { formatDate } from '@/lib/domain/calendar';
// today(), not the TODAY constant: that is evaluated once at module load, which goes stale in a
// server process that outlives a single day.
import { today } from '@/lib/domain/clock';
import { sendEmail } from '@/lib/email/send';
import { prepLinkEmail } from '@/lib/email/transactional';

/**
 * Wednesday: sends the join link for tomorrow's preparatory class.
 *
 * Scheduled for 08:00 on Wednesday. The schedule lives in `vercel.json`, which cannot hold a
 * comment; on Netlify it was declared beside the code, so this note replaces that.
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

  // Queried directly rather than through getNextPrepSession, which falls back to the last past
  // session once the year is done — that would email the workforce about a Thursday long gone.
  const upcoming = unwrap(
    await client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', year.id)
      .gte('session_date', today())
      .order('session_date')
      .limit(1),
    'Loading the next prep session',
  );

  const session = upcoming[0];
  if (session === undefined) return Response.json({ skipped: 'No upcoming prep session' });

  const recipients = await eligibleRecipients(client, session.id, session.mode);
  if (recipients.length === 0) {
    return Response.json({ sessionDate: session.session_date, sent: 0, recipients: 0 });
  }

  const sessionDate = formatDate(session.session_date);

  const outcomes = await Promise.all(
    recipients.map(async (person) => {
      const outcome = await sendEmail(
        prepLinkEmail({
          to: person.email,
          fullName: person.fullName,
          sessionDate,
          isAlwaysRemote: person.isAlwaysRemote,
        }),
      );
      return { email: person.email, ...outcome };
    }),
  );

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
  isAlwaysRemote: boolean;
}

/**
 * The same rule `getPrepRoomAccess` applies when someone actually joins: always-remote, a pass for
 * this week, or a combined session the whole workforce attends online.
 */
async function eligibleRecipients(
  client: Client,
  prepSessionId: string,
  mode: string,
): Promise<Recipient[]> {
  const profiles = unwrap(
    await client
      .from('profiles')
      .select('id, full_name, email, is_always_remote')
      .eq('is_active', true),
    'Loading the workforce',
  );

  if (mode === 'combined') {
    return profiles.map(toRecipient);
  }

  const passes = unwrap(
    await client.from('pass_requests').select('profile_id').eq('prep_session_id', prepSessionId),
    'Loading this week’s passes',
  );

  const withPass = new Set(passes.map((row) => row.profile_id));

  return profiles
    .filter((profile) => profile.is_always_remote || withPass.has(profile.id))
    .map(toRecipient);
}

function toRecipient(profile: {
  full_name: string;
  email: string;
  is_always_remote: boolean;
}): Recipient {
  return {
    email: profile.email,
    fullName: profile.full_name,
    isAlwaysRemote: profile.is_always_remote,
  };
}
