import { serviceClient } from '@/lib/supabase/clients';
import { embedded, unwrap, type Client } from '@/lib/supabase/typed';
import { getActiveSchoolYear } from '@/lib/data/supabase/core';
import { prepStandings } from '@/lib/data/supabase/shared';
import type { AttendanceStatus, SchoolYear } from '@/lib/data/types';
import { cronRefusal, isAuthorisedCron } from '@/lib/cron/auth';
import {
  consecutiveAbsences,
  workforceLetterMoment,
  type SundayRecord,
} from '@/lib/domain/absence';
import { addDays } from '@/lib/domain/calendar';
import { today } from '@/lib/domain/clock';
import { claimAndSend, emptyTally, type LetterTally } from '@/lib/email/letters';
import { workforceAbsenceLetter, type WorkforceDay } from '@/lib/email/pastoral';
import { lastFreeThursdayEmail } from '@/lib/email/transactional';
import { greetingName } from '@/lib/email/text';

/**
 * Days read back per worker. A run longer than this is still a run longer than three, which is all
 * the letter needs to know, and the window keeps every query well under PostgREST's row cap.
 */
const LOOKBACK_WEEKS = 8;

/** A Thursday or Sunday is written about only in the week after it, never weeks late. */
const RECENT_DAYS = 7;

/**
 * The Pastor's letters to the workforce, and the notice that the year's free Thursdays are spent.
 *
 * Scheduled for 19:00 UTC (20:00 Lagos) on Tuesday and Friday. Attendance can only be marked on the
 * day itself, so by then it is final: Friday writes about Thursday's prep, Tuesday about Sunday,
 * beside the students' letters. Each run checks both days; the one it is not for finds its letters
 * already written, which is also what lets a missed run be made up by the next.
 *
 * Every letter is claimed before it is sent, so Vercel's best-effort delivery — which may invoke the
 * same schedule twice — cannot write to anyone twice.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request)) return cronRefusal();

  const client = serviceClient() as Client;

  const year = await getActiveSchoolYear(client);
  if (year === null) return Response.json({ skipped: 'No active school year' });

  const on = today();
  const workers = await activeWorkers(client);
  if (workers.length === 0) return Response.json({ skipped: 'No active workforce' });

  const thursday = await thursdayLetters(client, year, workers, on);
  const sunday = await sundayLetters(client, year, workers, on);
  const lastFreeThursday = await lastFreeThursdayNotices(client, year, workers, on);

  return Response.json({ on, thursday, sunday, lastFreeThursday });
}

interface Worker {
  id: string;
  fullName: string;
  surname: string | null;
  email: string;
  isAlwaysRemote: boolean;
  /** The date they joined the workforce: a day before it was never theirs to miss. */
  joinedOn: string;
}

async function activeWorkers(client: Client): Promise<Worker[]> {
  const rows = unwrap(
    await client
      .from('profiles')
      .select('id, full_name, surname, email, is_always_remote, created_at')
      .eq('is_active', true),
    'Loading the workforce',
  );

  return rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    surname: row.surname,
    email: row.email,
    isAlwaysRemote: row.is_always_remote,
    joinedOn: row.created_at.slice(0, 10),
  }));
}

/**
 * Letters about missed Thursdays, for the most recent prep class.
 *
 * Absence is read the way the year-end review reads it, but more cautiously, since this one writes
 * to a person:
 * - A Thursday where no one's attendance was recorded was not taken, and counts for nothing.
 * - A record says what it says.
 * - No record is an absence only for someone the room would have recorded — always-remote, holding
 *   an approved pass, or in a combined session. For anyone else it is an unmarked name, and a letter
 *   saying we missed them might go to someone who was in the room.
 */
async function thursdayLetters(
  client: Client,
  year: SchoolYear,
  workers: readonly Worker[],
  on: string,
): Promise<LetterTally> {
  const tally = emptyTally();

  const sessions = unwrap(
    await client
      .from('prep_sessions')
      .select('id, session_date, mode')
      .eq('school_year_id', year.id)
      .lt('session_date', on)
      .gte('session_date', addDays(on, -7 * LOOKBACK_WEEKS))
      .order('session_date', { ascending: false }),
    'Loading recent prep sessions',
  );

  const latest = sessions[0];
  if (latest === undefined || latest.session_date < addDays(on, -RECENT_DAYS)) return tally;

  const sessionIds = sessions.map((session) => session.id);

  const [attendance, passes] = await Promise.all([
    client
      .from('prep_attendance')
      .select('prep_session_id, profile_id, status')
      .in('prep_session_id', sessionIds),
    client
      .from('pass_requests')
      .select('prep_session_id, profile_id')
      .in('prep_session_id', sessionIds)
      .in('status', ['granted', 'consumed']),
  ]);

  const marks = unwrap(attendance, 'Loading prep attendance');
  const approved = new Set(
    unwrap(passes, 'Loading prep passes').map((pass) => key(pass.prep_session_id, pass.profile_id)),
  );

  const status = new Map(
    marks.map((mark) => [key(mark.prep_session_id, mark.profile_id), mark.status]),
  );
  const taken = new Set(marks.map((mark) => mark.prep_session_id));

  // Nothing recorded for the latest Thursday at all: it was not taken, so no one is written to.
  if (!taken.has(latest.id)) return tally;

  const history = await lastLetters(client, 'thursday_absence', on);

  for (const worker of workers) {
    const records: SundayRecord[] = sessions.map((session) => {
      const theirs = key(session.id, worker.id);
      const isTheirs = taken.has(session.id) && session.session_date >= worker.joinedOn;
      const expectedOnline =
        worker.isAlwaysRemote || session.mode === 'combined' || approved.has(theirs);

      let attendanceOn: AttendanceStatus | null = null;
      if (isTheirs) attendanceOn = status.get(theirs) ?? (expectedOnline ? 'absent' : null);

      return { sessionDate: session.session_date, attendance: attendanceOn };
    });

    await writeAbsenceLetter(client, worker, 'thursday', records, history, tally);
  }

  return tally;
}

/**
 * Letters about missed Sundays, for the most recent Sunday.
 *
 * A worker's Sunday is recorded only when they were on duty, and an absence is marked as one, so
 * here the record is the whole story: no record, no letter.
 */
async function sundayLetters(
  client: Client,
  year: SchoolYear,
  workers: readonly Worker[],
  on: string,
): Promise<LetterTally> {
  const tally = emptyTally();

  const rows = unwrap(
    await client
      .from('sunday_attendance')
      .select('profile_id, session_date, status')
      .eq('school_year_id', year.id)
      .lte('session_date', on)
      .gte('session_date', addDays(on, -7 * LOOKBACK_WEEKS))
      .order('session_date', { ascending: false }),
    'Loading Sunday attendance',
  );

  const latest = rows[0]?.session_date;
  if (latest === undefined || latest < addDays(on, -RECENT_DAYS)) return tally;

  const byWorker = new Map<string, SundayRecord[]>();
  for (const row of rows) {
    const list = byWorker.get(row.profile_id) ?? [];
    list.push({ sessionDate: row.session_date, attendance: row.status });
    byWorker.set(row.profile_id, list);
  }

  const history = await lastLetters(client, 'sunday_absence', on);

  for (const worker of workers) {
    const records = byWorker.get(worker.id) ?? [];
    // Only someone on duty on the latest Sunday is written to about it.
    if (records[0]?.sessionDate !== latest) continue;

    await writeAbsenceLetter(client, worker, 'sunday', records, history, tally);
  }

  return tally;
}

/**
 * Writes to one worker if their latest day was missed and a letter is due.
 *
 * The latest record must itself be an absence. `consecutiveAbsences` steps over an unmarked day,
 * which is right for counting a run, but would otherwise write today about a miss from weeks ago.
 */
async function writeAbsenceLetter(
  client: Client,
  worker: Worker,
  day: WorkforceDay,
  records: readonly SundayRecord[],
  history: Map<string, string>,
  tally: LetterTally,
): Promise<void> {
  const latest = records[0];
  if (latest === undefined || latest.attendance !== 'absent') return;

  const last = history.get(worker.id);
  const weeksSince =
    last === undefined ? Number.POSITIVE_INFINITY : weeksBetween(last, latest.sessionDate);

  const moment = workforceLetterMoment(consecutiveAbsences(records), weeksSince);
  if (moment === null) return;

  await claimAndSend(
    client.from('workforce_letters').insert({
      profile_id: worker.id,
      kind: day === 'thursday' ? 'thursday_absence' : 'sunday_absence',
      session_date: latest.sessionDate,
      moment,
    }),
    () =>
      workforceAbsenceLetter({
        to: worker.email,
        firstName: greetingName(worker.fullName, worker.surname),
        day,
        moment,
      }),
    tally,
    `${day === 'thursday' ? 'Thursday' : 'Sunday'} letter to ${worker.email}`,
  );
}

/**
 * Tells a worker their free Thursdays are spent, the week they spend the last one.
 *
 * Sent after the Thursday rather than when the pass was approved: an unspent pass can be given back
 * before the class, and a notice sent on approval would then be wrong.
 */
async function lastFreeThursdayNotices(
  client: Client,
  year: SchoolYear,
  workers: readonly Worker[],
  on: string,
): Promise<LetterTally> {
  const tally = emptyTally();
  if (year.freeThursdayAllowance <= 0) return tally;

  const standings = await prepStandings(client, workers, year.id);
  const spent = workers.filter((worker) => {
    const standing = standings.get(worker.id);
    return standing !== undefined && !standing.isExempt && standing.remaining === 0;
  });
  if (spent.length === 0) return tally;

  // A pass from their own allowance, on a Thursday in the past week: the one that used up the last.
  const passes = unwrap(
    await client
      .from('pass_requests')
      .select('profile_id, prep_sessions!inner(session_date, school_year_id)')
      .in(
        'profile_id',
        spent.map((worker) => worker.id),
      )
      .eq('consumed_allowance', true)
      .in('status', ['granted', 'consumed'])
      .eq('prep_sessions.school_year_id', year.id)
      .lt('prep_sessions.session_date', on)
      .gte('prep_sessions.session_date', addDays(on, -RECENT_DAYS)),
    'Loading the past week’s passes',
  );

  const spentOn = new Map(
    passes.map((raw) => {
      const pass = embedded<{ profile_id: string; prep_sessions: { session_date: string } }>(raw);
      return [pass.profile_id, pass.prep_sessions.session_date];
    }),
  );

  for (const worker of spent) {
    const sessionDate = spentOn.get(worker.id);
    if (sessionDate === undefined) continue;

    await claimAndSend(
      client.from('workforce_letters').insert({
        profile_id: worker.id,
        kind: 'last_free_thursday',
        session_date: sessionDate,
      }),
      () =>
        lastFreeThursdayEmail({
          to: worker.email,
          fullName: worker.fullName,
          surname: worker.surname,
          allowance: year.freeThursdayAllowance,
        }),
      tally,
      `Last free Thursday notice to ${worker.email}`,
    );
  }

  return tally;
}

/**
 * The date each worker was last written to about this day, keyed by profile.
 *
 * Only within the lookback: a letter older than that is far past the four-week gap, and reading
 * every letter ever written would grow without end.
 */
async function lastLetters(
  client: Client,
  kind: 'thursday_absence' | 'sunday_absence',
  on: string,
): Promise<Map<string, string>> {
  const rows = unwrap(
    await client
      .from('workforce_letters')
      .select('profile_id, session_date')
      .eq('kind', kind)
      .gte('session_date', addDays(on, -7 * LOOKBACK_WEEKS))
      .order('session_date', { ascending: false }),
    'Loading earlier letters',
  );

  const latest = new Map<string, string>();
  for (const row of rows) {
    if (!latest.has(row.profile_id)) latest.set(row.profile_id, row.session_date);
  }
  return latest;
}

/** One worker on one Thursday, as a lookup key. */
function key(sessionId: string, profileId: string): string {
  return `${sessionId}:${profileId}`;
}

/**
 * Whole weeks between two of the same weekday. Counted from the days the letters were about, not
 * from when the scheduler happened to send them, so a run a few minutes early is still four weeks.
 */
function weeksBetween(earlier: string, later: string): number {
  return Math.floor((Date.parse(later) - Date.parse(earlier)) / (7 * 86_400_000));
}
