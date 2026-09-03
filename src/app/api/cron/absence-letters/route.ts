import { serviceClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import { getActiveSchoolYear } from '@/lib/data/supabase/core';
import { cronRefusal, isAuthorisedCron } from '@/lib/cron/auth';
import { consecutiveAbsences, letterStage, type SundayRecord } from '@/lib/domain/absence';
import { today } from '@/lib/domain/clock';
import { sendEmail } from '@/lib/email/send';
import { absenceLetter } from '@/lib/email/pastoral';

/** Sundays to read back per student: a quarter is 13–14, which is further than any letter looks. */
const LOOKBACK = 14;

/**
 * Sends the Resident Pastor's letter to students who have missed consecutive Sundays.
 *
 * Scheduled for 19:00 on Tuesday — two days after Sunday, so the week's registers have had time to
 * be taken. The schedule itself lives in `vercel.json`, which cannot hold a comment; on Netlify it
 * was declared beside the code, so this note is what replaces that.
 *
 * Which letter — or none — is decided by `lib/domain/absence`, and every letter written is recorded
 * so a rerun cannot write twice and a long absence is written to monthly rather than weekly. That
 * matters more on Vercel than it did on Netlify: cron delivery there is explicitly best-effort and
 * may invoke the same schedule more than once, so the job has to be safe to repeat.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorisedCron(request)) return cronRefusal();

  const client = serviceClient() as Client;

  const year = await getActiveSchoolYear(client);
  if (year === null) return Response.json({ skipped: 'No active school year' });

  const lastSunday = await mostRecentSessionDate(client, year.id);
  if (lastSunday === null) return Response.json({ skipped: 'No Sundays recorded yet' });

  const candidates = await studentsWithRecentRecords(client, year.id);

  let written = 0;
  let sent = 0;
  const undelivered: string[] = [];

  for (const candidate of candidates) {
    // No address, no letter. The SMS path reaches these students instead.
    if (candidate.email === null || candidate.email === '') continue;

    const run = consecutiveAbsences(candidate.records);
    const stage = letterStage(run, await weeksSinceLastLetter(client, candidate.id));
    if (stage === null) continue;

    // Claim the week first. Inserting before sending means a crash mid-run cannot cause a second
    // letter on the next attempt; the unique constraint refuses a duplicate outright.
    const { error: claimError } = await client
      .from('pastoral_letters')
      .insert({ student_id: candidate.id, session_date: lastSunday, stage });

    if (claimError !== null) continue; // Already written for this Sunday.
    written += 1;

    const outcome = await sendEmail(
      absenceLetter({ to: candidate.email, firstName: candidate.firstName, stage }),
    );

    if (outcome.status === 'sent') sent += 1;
    else undelivered.push(`${candidate.email}: ${outcome.reason}`);
  }

  for (const failure of undelivered) console.error(`Absence letter not sent — ${failure}`);

  return Response.json({ sunday: lastSunday, written, sent, undelivered: undelivered.length });
}

async function mostRecentSessionDate(client: Client, schoolYearId: string): Promise<string | null> {
  const { data } = await client
    .from('class_sessions')
    .select('session_date, classes!inner(school_year_id)')
    .eq('classes.school_year_id', schoolYearId)
    .lte('session_date', today())
    .order('session_date', { ascending: false })
    .limit(1);

  return data?.[0]?.session_date ?? null;
}

interface Candidate {
  id: string;
  firstName: string;
  email: string | null;
  records: SundayRecord[];
}

/**
 * Every enrolled student with their recent Sundays, most recent first.
 *
 * Read in one pass rather than per student: a congregation is hundreds of people, and a query each
 * would turn one weekly job into hundreds of round trips.
 */
async function studentsWithRecentRecords(
  client: Client,
  schoolYearId: string,
): Promise<Candidate[]> {
  const { data: enrolled } = await client
    .from('enrollments')
    .select('student_id, students!inner(id, full_name, email, is_active)')
    .eq('school_year_id', schoolYearId)
    .is('ended_on', null);

  if (enrolled === null) return [];

  const students = enrolled
    .map((row) => row.students as unknown as Student)
    .filter((student) => student.is_active);

  if (students.length === 0) return [];

  const { data: entries } = await client
    .from('register_entries')
    .select('student_id, attendance, class_sessions!inner(session_date)')
    .in(
      'student_id',
      students.map((student) => student.id),
    )
    .lte('class_sessions.session_date', today())
    .order('session_date', { ascending: false, referencedTable: 'class_sessions' });

  const byStudent = new Map<string, SundayRecord[]>();
  for (const row of entries ?? []) {
    const entry = row as unknown as Entry;
    const list = byStudent.get(entry.student_id) ?? [];
    if (list.length < LOOKBACK) {
      list.push({ sessionDate: entry.class_sessions.session_date, attendance: entry.attendance });
    }
    byStudent.set(entry.student_id, list);
  }

  return students.map((student) => ({
    id: student.id,
    firstName: student.full_name.split(' ')[0] ?? student.full_name,
    email: student.email,
    records: (byStudent.get(student.id) ?? []).sort((a, b) =>
      b.sessionDate.localeCompare(a.sessionDate),
    ),
  }));
}

async function weeksSinceLastLetter(client: Client, studentId: string): Promise<number> {
  const { data } = await client
    .from('pastoral_letters')
    .select('sent_at')
    .eq('student_id', studentId)
    .order('sent_at', { ascending: false })
    .limit(1);

  const last = data?.[0]?.sent_at;
  if (last === undefined) return Number.POSITIVE_INFINITY;

  return Math.floor((Date.now() - Date.parse(last)) / (7 * 86_400_000));
}

interface Student {
  id: string;
  full_name: string;
  email: string | null;
  is_active: boolean;
}

interface Entry {
  student_id: string;
  attendance: 'present' | 'late' | 'absent';
  class_sessions: { session_date: string };
}
