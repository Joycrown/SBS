import { MAX_SESSION_SCORE, sessionScore } from '@/lib/domain/scoring';
import { studentCode } from '@/lib/domain/studentCode';
import type {
  AttendanceStatus,
  DateOnly,
  Enrollment,
  EnrollmentEndReason,
  Student,
  Uuid,
} from '@/lib/data/types';
import type {
  ClassSessionSummary,
  ContactMatch,
  NameMatch,
  CreateStudentInput,
  Paginated,
  QuarterClassSummary,
  RosterChange,
  StudentDetail,
  StudentQuery,
  StudentScoreTotals,
  StudentSessionEntry,
  UpdateStudentInput,
} from '@/lib/data/repository';
import {
  toCategory,
  toClass,
  toClassSession,
  toEnrollment,
  toRegisterEntry,
  toStudent,
  toVisitor,
} from '@/lib/supabase/mappers';
import {
  embedded,
  RepositoryError,
  unwrap,
  unwrapMaybe,
  type Client,
  type Row,
  type Update,
} from '@/lib/supabase/typed';
import { listQuarters } from './core';
import { requireActiveYearId, today } from './shared';

export async function listStudents(
  client: Client,
  query: StudentQuery,
): Promise<Paginated<Student>> {
  const search = searchFilter(query);
  const range = pageRange(query);

  /*
   * The class and category filters are on enrolment, applied through a join on it.
   *
   * They used to collect the matching students' ids first and then ask for those students by id:
   * two round trips one after the other, three for a category, which also had to list its classes.
   * And every id went into the URL — for a large category, hundreds of them.
   */
  if (query.classId !== undefined || query.categoryId !== undefined) {
    let request = client
      .from('students')
      .select('*, enrollments!inner(class_id, classes!inner(category_id))', { count: 'exact' })
      .is('enrollments.ended_on', null)
      .order('full_name');

    request =
      query.classId !== undefined
        ? request.eq('enrollments.class_id', query.classId)
        : request.eq('enrollments.classes.category_id', query.categoryId ?? '');
    if (query.includeInactive !== true) request = request.eq('is_active', true);
    if (search !== null) request = request.or(search);
    if (range !== null) request = request.range(range.from, range.to);

    const result = await request;
    const rows = unwrap(result, 'Loading students');

    return { rows: rows.map(toStudent), total: result.count ?? rows.length };
  }

  let request = client.from('students').select('*', { count: 'exact' }).order('full_name');

  if (query.includeInactive !== true) request = request.eq('is_active', true);
  if (search !== null) request = request.or(search);
  if (range !== null) request = request.range(range.from, range.to);

  const result = await request;
  const rows = unwrap(result, 'Loading students');

  return { rows: rows.map(toStudent), total: result.count ?? rows.length };
}

/** The search box as a PostgREST `or` filter, or null when nothing was typed. */
function searchFilter(query: StudentQuery): string | null {
  const search = query.search?.trim() ?? '';
  if (search.length === 0) return null;

  // A code is an exact identifier; a name is a fragment. Either may be what was typed.
  const escaped = search.replace(/[%,()]/g, ' ');
  return `full_name.ilike.%${escaped}%,student_code.ilike.${escaped}`;
}

/** The rows a page covers, or null for the first page with no limit. */
function pageRange(query: StudentQuery): { from: number; to: number } | null {
  const offset = query.offset ?? 0;
  if (query.limit !== undefined) return { from: offset, to: offset + query.limit - 1 };
  if (offset > 0) return { from: offset, to: offset + 999 };
  return null;
}

export async function getStudent(client: Client, studentId: Uuid): Promise<Student | null> {
  const row = unwrapMaybe(
    await client.from('students').select('*').eq('id', studentId).maybeSingle(),
    'Loading the student',
  );
  return row === null ? null : toStudent(row);
}

export async function getStudentDetail(
  client: Client,
  studentId: Uuid,
  schoolYearId?: Uuid,
): Promise<StudentDetail | null> {
  /*
   * Everything keyed on the student, in one round trip.
   *
   * This used to read the student, then the enrolments, then the year's quarters, then one score
   * query per quarter, then the visitor they were converted from — five round trips one after the
   * other. None of those needed anything but the student's id: the visitor comes embedded, and the
   * per-quarter totals are split out of one read of the student's marks below. Only the quarters can
   * wait on the enrolments, when no year was asked for, and those are almost always cached.
   */
  const [studentResult, enrolmentResult, entryResult, askedQuarters] = await Promise.all([
    client
      .from('students')
      .select('*, origin_visitor:visitors!students_converted_from_visitor_fkey(*)')
      .eq('id', studentId)
      .maybeSingle(),
    client
      .from('enrollments')
      .select('*, classes!inner(*, categories!inner(*))')
      .eq('student_id', studentId)
      .order('started_on', { ascending: false }),
    client
      .from('register_entries')
      .select('attendance, participation_score, classwork_score, class_sessions!inner(quarter_id)')
      .eq('student_id', studentId),
    schoolYearId === undefined ? Promise.resolve(null) : listQuarters(client, schoolYearId),
  ]);

  const student = unwrapMaybe(studentResult, 'Loading the student');
  if (student === null) return null;

  const enrolments = unwrap(enrolmentResult, 'Loading enrolment history');
  const entries = unwrap(entryResult, 'Loading scores');

  const open = enrolments.find((row) => row.ended_on === null);
  const currentClassRow = open === undefined ? null : embedded<Row<'classes'>>(open.classes);
  // Newest first, so between years — last year closed, this year not yet placed — the student still
  // shows the category and the year they were last in rather than nothing.
  const latest = open ?? enrolments[0];

  const yearId = schoolYearId ?? latest?.school_year_id ?? null;
  const quarters = askedQuarters ?? (yearId === null ? [] : await listQuarters(client, yearId));

  const quarterTotals = quarters.map((quarter) => ({
    quarter,
    totals: totalsFrom(
      studentId,
      entries.filter(
        (entry) => embedded<{ quarter_id: Uuid }>(entry.class_sessions).quarter_id === quarter.id,
      ),
    ),
  }));

  // Null when they were never a visitor, and when the visitor's class is one the reader cannot see.
  const originVisitor = embedded<Row<'visitors'> | null>(student.origin_visitor);

  return {
    student: toStudent(student),
    category:
      latest === undefined
        ? null
        : toCategory(
            embedded<Row<'categories'>>(
              embedded<{ categories: Row<'categories'> }>(latest.classes).categories,
            ),
          ),
    currentClass: currentClassRow === null ? null : toClass(currentClassRow),
    enrollments: enrolments.map((row) => ({
      enrollment: toEnrollment(embedded<Row<'enrollments'>>(row)),
      className: embedded<Row<'classes'>>(row.classes).name,
    })),
    schoolYearId: yearId,
    quarterTotals,
    originVisitor: originVisitor === null ? null : toVisitor(originVisitor),
  };
}

export async function listStudentSessions(
  client: Client,
  studentId: Uuid,
  on: DateOnly,
): Promise<StudentSessionEntry[]> {
  // Every Sunday of every class they have been enrolled in, reached through the enrolment rather
  // than by first listing those classes' ids, so both reads go out at once instead of one after the
  // other.
  const [sessions, entries] = await Promise.all([
    client
      .from('class_sessions')
      .select('*, classes!inner(name, school_year_id, enrollments!inner(student_id))')
      .eq('classes.enrollments.student_id', studentId),
    client.from('register_entries').select('*').eq('student_id', studentId),
  ]);

  const entryRows = unwrap(entries, 'Loading the register');

  return unwrap(sessions, 'Loading Sundays')
    .map((row) => ({
      session: toClassSession(row),
      className: embedded<{ name: string }>(row.classes).name,
      schoolYearId: embedded<{ school_year_id: Uuid }>(row.classes).school_year_id,
      entry:
        entryRows.filter((entry) => entry.class_session_id === row.id).map(toRegisterEntry)[0] ??
        null,
    }))
    // Sundays that have happened first, most recent at the top; future ones last.
    .sort((a, b) => {
      const aFuture = a.session.sessionDate > on ? 1 : 0;
      const bFuture = b.session.sessionDate > on ? 1 : 0;
      if (aFuture !== bFuture) return aFuture - bFuture;
      return b.session.sessionDate.localeCompare(a.session.sessionDate);
    });
}

export async function createStudent(
  client: Client,
  input: CreateStudentInput,
  classId: Uuid,
  convertedFromVisitorId: Uuid | null = null,
): Promise<Student> {
  const year = unwrapMaybe(
    await client
      .from('school_years')
      .select('id, starts_on')
      .eq('status', 'active')
      .maybeSingle(),
    'Loading the active school year',
  );
  if (year === null) throw new Error('There is no active school year. Set one up to begin.');

  const code = await nextStudentCode(client, input.categoryCode, Number(year.starts_on.slice(0, 4)));

  const student = unwrap(
    await client
      .from('students')
      .insert({
        student_code: code,
        full_name: input.fullName,
        gender: input.gender,
        dob_day: input.dobDay ?? null,
        dob_month: input.dobMonth ?? null,
        dob_year: input.dobYear ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        occupation: input.occupation ?? null,
        guardian_name: input.guardianName ?? null,
        guardian_phone: input.guardianPhone ?? null,
        converted_from_visitor_id: convertedFromVisitorId,
      })
      .select('*')
      .single(),
    'Adding the student',
  );

  unwrap(
    await client
      .from('enrollments')
      .insert({
        student_id: student.id,
        class_id: classId,
        school_year_id: year.id,
        started_on: today(),
      })
      .select('id')
      .single(),
    'Enrolling the student',
  );

  return toStudent(student);
}

/**
 * A proposed code: right year and category, but only a guess at the number.
 *
 * The guess is read as the signed-in user, and a teacher sees only their own class's students, so
 * it is often a number another class already holds. The database replaces the number on insert
 * with the true next one (migration 0030), so only the prefix of what this returns is kept.
 */
async function nextStudentCode(
  client: Client,
  categoryCode: CreateStudentInput['categoryCode'],
  yearStart: number,
): Promise<string> {
  const prefix = studentCode(categoryCode, yearStart, 0).slice(0, -4);

  const latest = unwrap(
    await client
      .from('students')
      .select('student_code')
      .like('student_code', `${prefix}%`)
      .order('student_code', { ascending: false })
      .limit(1),
    'Issuing a student code',
  );

  const last = latest[0]?.student_code;
  const sequence = last === undefined ? 1 : Number(last.slice(-4)) + 1;

  return studentCode(categoryCode, yearStart, sequence);
}

export async function updateStudent(
  client: Client,
  studentId: Uuid,
  input: UpdateStudentInput,
): Promise<Student> {
  // The student code is issued once and never edited, and scores live on register entries.
  const patch: Update<'students'> = {};
  if (input.fullName !== undefined) patch.full_name = input.fullName;
  if (input.gender !== undefined) patch.gender = input.gender;
  if (input.dobDay !== undefined) patch.dob_day = input.dobDay;
  if (input.dobMonth !== undefined) patch.dob_month = input.dobMonth;
  if (input.dobYear !== undefined) patch.dob_year = input.dobYear;
  if (input.phone !== undefined) patch.phone = input.phone;
  if (input.email !== undefined) patch.email = input.email;
  if (input.address !== undefined) patch.address = input.address;
  if (input.occupation !== undefined) patch.occupation = input.occupation;
  if (input.guardianName !== undefined) patch.guardian_name = input.guardianName;
  if (input.guardianPhone !== undefined) patch.guardian_phone = input.guardianPhone;

  if (Object.keys(patch).length === 0) {
    const current = unwrap(
      await client.from('students').select('*').eq('id', studentId).single(),
      'Loading the student',
    );
    return toStudent(current);
  }

  const row = unwrap(
    await client.from('students').update(patch).eq('id', studentId).select('*').single(),
    'Saving the student',
  );

  return toStudent(row);
}

export async function archiveStudent(
  client: Client,
  studentId: Uuid,
  isActive: boolean,
): Promise<Student> {
  // Archiving ends the open enrolment too, or the student stays on their class roster while being
  // hidden from the school-wide list, which reads as a bug to whoever is looking at the roster.
  if (!isActive) {
    unwrap(
      await client
        .from('enrollments')
        .update({ ended_on: today(), end_reason: 'left_school' })
        .eq('student_id', studentId)
        .is('ended_on', null)
        .select('id'),
      'Closing the enrolment',
    );
  }

  const row = unwrap(
    await client
      .from('students')
      .update({ is_active: isActive })
      .eq('id', studentId)
      .select('*')
      .single(),
    isActive ? 'Restoring the student' : 'Archiving the student',
  );

  return toStudent(row);
}

export async function countStudentRecords(client: Client, studentId: Uuid): Promise<number> {
  const result = await client
    .from('register_entries')
    .select('id', { count: 'exact', head: true })
    .eq('student_id', studentId);

  if (result.error !== null) throw new RepositoryError('Counting records', result.error);
  return result.count ?? 0;
}

export async function deleteStudent(client: Client, studentId: Uuid): Promise<void> {
  // Checked here rather than left to the database: registers cascade on delete, so nothing would
  // stop this, and scores decide prizes. Archiving is the answer for a student with history.
  const records = await countStudentRecords(client, studentId);
  if (records > 0) {
    throw new Error(
      `This student has ${records} recorded ${records === 1 ? 'Sunday' : 'Sundays'}. Archive them instead, so their marks are kept.`,
    );
  }

  unwrap(
    await client.from('students').delete().eq('id', studentId).select('id'),
    'Deleting the student',
  );
}

export async function listEnrollments(client: Client, studentId: Uuid): Promise<Enrollment[]> {
  const rows = unwrap(
    await client
      .from('enrollments')
      .select('*')
      .eq('student_id', studentId)
      .order('started_on', { ascending: false }),
    'Loading enrolment history',
  );

  return rows.map(toEnrollment);
}

/**
 * The open enrolment for many students at once, keyed by student.
 *
 * The CSV export used to call `listEnrollments` per student — 25 parallel queries for one page, and
 * every one of them fetching that student's whole history to pick the single open row out of it.
 * One query returning only the open rows does the same job.
 */
export async function listOpenEnrollments(
  client: Client,
  studentIds: readonly Uuid[],
): Promise<Map<Uuid, Enrollment>> {
  const open = new Map<Uuid, Enrollment>();
  if (studentIds.length === 0) return open;

  const rows = unwrap(
    await client
      .from('enrollments')
      .select('*')
      .in('student_id', [...studentIds])
      .is('ended_on', null),
    'Loading enrolment',
  );

  // A student holds at most one open enrolment per year, enforced by a unique index.
  for (const row of rows) open.set(row.student_id, toEnrollment(row));
  return open;
}

export async function enrollStudent(
  client: Client,
  studentId: Uuid,
  classId: Uuid,
): Promise<Enrollment> {
  const schoolYearId = await requireActiveYearId(client);

  const row = unwrap(
    await client
      .from('enrollments')
      .insert({
        student_id: studentId,
        class_id: classId,
        school_year_id: schoolYearId,
        started_on: today(),
      })
      .select('*')
      .single(),
    'Enrolling the student',
  );

  return toEnrollment(row);
}

export async function endEnrollment(
  client: Client,
  enrollmentId: Uuid,
  reason: EnrollmentEndReason,
): Promise<Enrollment> {
  const row = unwrap(
    await client
      .from('enrollments')
      .update({ ended_on: today(), end_reason: reason })
      .eq('id', enrollmentId)
      .select('*')
      .single(),
    'Removing the student',
  );

  return toEnrollment(row);
}

export async function removeFromClass(
  client: Client,
  studentId: Uuid,
  classId: Uuid,
  reason: EnrollmentEndReason,
): Promise<Enrollment> {
  const open = unwrapMaybe(
    await client
      .from('enrollments')
      .select('id')
      .eq('student_id', studentId)
      .eq('class_id', classId)
      .is('ended_on', null)
      .maybeSingle(),
    'Loading the enrolment',
  );
  if (open === null) throw new Error('That student is not currently in this class.');

  return endEnrollment(client, open.id, reason);
}

/**
 * Moves a student from their class into another one in the same year.
 *
 * Their enrolment in the class they leave is ended rather than changed, so that class keeps every
 * Sunday they were marked in, and the new one starts from today. Recorded as `moved_class`, or as
 * `moved_category` when the new class is in another category.
 *
 * Two writes, because the one-open-enrolment index needs the old one closed before the new one
 * opens. If opening fails, the old one is reopened, so a failed move leaves the student where they
 * were rather than in no class at all.
 */
export async function moveStudent(
  client: Client,
  studentId: Uuid,
  toClassId: Uuid,
): Promise<Enrollment> {
  const [openResult, targetResult] = await Promise.all([
    client
      .from('enrollments')
      .select('*, classes!inner(category_id)')
      .eq('student_id', studentId)
      .is('ended_on', null)
      .maybeSingle(),
    client
      .from('classes')
      .select('id, name, category_id, school_year_id, is_archived')
      .eq('id', toClassId)
      .maybeSingle(),
  ]);

  const open = unwrapMaybe(openResult, 'Loading the enrolment');
  const target = unwrapMaybe(targetResult, 'Loading the class');

  if (open === null) throw new Error('That student is not in a class right now.');
  if (target === null) throw new Error('That class could not be found.');
  if (open.class_id === toClassId) throw new Error(`They are already in ${target.name}.`);
  if (target.is_archived) {
    throw new Error(`${target.name} is archived, so nobody can be moved into it.`);
  }
  if (target.school_year_id !== open.school_year_id) {
    throw new Error('A student can only be moved into a class in the same school year.');
  }

  const fromCategory = embedded<{ category_id: Uuid }>(open.classes).category_id;
  const reason: EnrollmentEndReason =
    fromCategory === target.category_id ? 'moved_class' : 'moved_category';

  await endEnrollment(client, open.id, reason);

  try {
    const row = unwrap(
      await client
        .from('enrollments')
        .insert({
          student_id: studentId,
          class_id: toClassId,
          school_year_id: open.school_year_id,
          started_on: today(),
        })
        .select('*')
        .single(),
      'Enrolling them in the new class',
    );
    return toEnrollment(row);
  } catch (error) {
    await client
      .from('enrollments')
      .update({ ended_on: null, end_reason: null })
      .eq('id', open.id);
    throw error;
  }
}

export async function getStudentTotals(
  client: Client,
  studentId: Uuid,
  quarterId?: Uuid,
): Promise<StudentScoreTotals> {
  let request = client
    .from('register_entries')
    .select('attendance, participation_score, classwork_score, class_sessions!inner(quarter_id)')
    .eq('student_id', studentId);

  if (quarterId !== undefined) request = request.eq('class_sessions.quarter_id', quarterId);

  return totalsFrom(studentId, unwrap(await request, 'Loading scores'));
}

/** A student's totals from marks already read, so several sets can come from one query. */
function totalsFrom(
  studentId: Uuid,
  entries: ReadonlyArray<{
    attendance: AttendanceStatus;
    participation_score: number;
    classwork_score: number;
  }>,
): StudentScoreTotals {
  const totals = { present: 0, late: 0, absent: 0, score: 0 };
  for (const entry of entries) {
    totals[entry.attendance] += 1;
    totals.score += sessionScore({
      attendance: entry.attendance,
      participation: entry.participation_score,
      classwork: entry.classwork_score,
    });
  }

  return {
    studentId,
    sessionsRecorded: entries.length,
    presentCount: totals.present,
    lateCount: totals.late,
    absentCount: totals.absent,
    totalScore: totals.score,
    maxPossibleScore: entries.length * MAX_SESSION_SCORE,
  };
}

/**
 * Sundays attended by each of these students, in one query.
 *
 * The roster used to call `getStudentTotals` once per student for this one figure: a request for
 * every name in the class, each downloading every mark that student had.
 *
 * Counted in the database, one row per student. Listing the marks instead would run into the API's
 * row limit for a large class with a few years behind it, and the counts would quietly come up short.
 * The filter on the embed narrows what is counted, not which students come back.
 */
export async function countAttendedSundays(
  client: Client,
  studentIds: readonly Uuid[],
): Promise<Map<Uuid, number>> {
  const counts = new Map<Uuid, number>();
  if (studentIds.length === 0) return counts;

  const rows = unwrap(
    await client
      .from('students')
      .select('id, register_entries(count)')
      .in('id', [...studentIds])
      .neq('register_entries.attendance', 'absent'),
    'Counting Sundays attended',
  );

  for (const row of rows) {
    // An embedded count arrives as a one-element list, `[{ count }]`.
    const count = embedded<Array<{ count: number }>>(row.register_entries)[0]?.count ?? 0;
    if (count > 0) counts.set(row.id, count);
  }
  return counts;
}

export async function listRosterChanges(client: Client, classId: Uuid): Promise<RosterChange[]> {
  const rows = unwrap(
    await client
      .from('enrollments')
      .select('*, students!inner(*)')
      .eq('class_id', classId),
    'Loading roster changes',
  );

  return rows
    .flatMap<RosterChange>((row) => {
      const student = toStudent(embedded<Row<'students'>>(row.students));
      const changes: RosterChange[] = [
        {
          id: `${row.id}-added`,
          student,
          action: 'added',
          reason: null,
          occurredOn: row.started_on,
        },
      ];

      if (row.ended_on !== null) {
        changes.push({
          id: `${row.id}-removed`,
          student,
          action: 'removed',
          reason: row.end_reason,
          occurredOn: row.ended_on,
        });
      }

      return changes;
    })
    .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
}

export async function getQuarterClassSummary(
  client: Client,
  classId: Uuid,
  quarterId: Uuid,
  on: DateOnly,
): Promise<QuarterClassSummary> {
  // The marks come embedded in their sessions. Asking for them separately meant naming every session,
  // so it could only go once the sessions had arrived: two round trips on the class's landing screen
  // where one does.
  const [sessionResult, enrolmentResult] = await Promise.all([
    client
      .from('class_sessions')
      .select('*, register_entries(attendance, participation_score, classwork_score)')
      .eq('class_id', classId)
      .eq('quarter_id', quarterId)
      .order('week_ordinal'),
    client.from('enrollments').select('id').eq('class_id', classId).is('ended_on', null),
  ]);

  const sessions = unwrap(sessionResult, 'Loading the quarter calendar');
  const enrolled = unwrap(enrolmentResult, 'Counting enrolment').length;

  const entries = sessions.flatMap((session) =>
    embedded<
      Array<{
        attendance: AttendanceStatus;
        participation_score: number;
        classwork_score: number;
      }>
    >(session.register_entries).map((entry) => ({ ...entry, class_session_id: session.id })),
  );

  let recordedSessions = 0;
  let attendedSum = 0;
  let scoreSum = 0;

  for (const session of sessions) {
    const marks = entries.filter((entry) => entry.class_session_id === session.id);
    if (marks.length === 0) continue;

    recordedSessions += 1;
    attendedSum += marks.filter((entry) => entry.attendance !== 'absent').length;
  }

  for (const entry of entries) {
    scoreSum += sessionScore({
      attendance: entry.attendance,
      participation: entry.participation_score,
      classwork: entry.classwork_score,
    });
  }

  // The session for today, or the most recent one that has passed.
  const current =
    sessions.find((row) => row.session_date === on) ??
    [...sessions].reverse().find((row) => row.session_date <= on) ??
    sessions[0] ??
    null;

  return {
    sessionsRecorded: recordedSessions,
    sessionsTotal: sessions.length,
    averageAttendanceRate:
      recordedSessions === 0 || enrolled === 0 ? 0 : attendedSum / (recordedSessions * enrolled),
    averageScore: entries.length === 0 ? 0 : scoreSum / entries.length,
    currentSession: current === null ? null : toClassSession(current),
    currentSessionRecorded:
      current === null
        ? 0
        : entries.filter((entry) => entry.class_session_id === current.id).length,
  };
}

export async function listClassSessionSummaries(
  client: Client,
  classId: Uuid,
  quarterId: Uuid,
  on: DateOnly,
): Promise<ClassSessionSummary[]> {
  /*
   * One round trip. Each Sunday's marks come embedded, and its visitors counted in the database —
   * the filter on that embed narrows what is counted, not which Sundays come back. Both used to be
   * asked for afterwards by naming every session, so they had to wait for the sessions to arrive.
   */
  const [sessionResult, enrolmentResult] = await Promise.all([
    client
      .from('class_sessions')
      .select(
        '*, register_entries(attendance, participation_score, classwork_score), visitor_attendance(count)',
      )
      .eq('class_id', classId)
      .eq('quarter_id', quarterId)
      .lte('session_date', on)
      .neq('visitor_attendance.attendance', 'absent'),
    client.from('enrollments').select('started_on, ended_on').eq('class_id', classId),
  ]);

  const sessions = unwrap(sessionResult, 'Loading Sundays');
  const enrolmentRows = unwrap(enrolmentResult, 'Loading enrolment');

  // Who was in the class on a given Sunday, not who is in it now: a student who joined later could
  // never have been marked, and one who left was legitimately marked at the time.
  const enrolledOn = (date: DateOnly): number =>
    enrolmentRows.filter(
      (row) => row.started_on <= date && (row.ended_on === null || row.ended_on >= date),
    ).length;

  return sessions
    .flatMap<ClassSessionSummary>((session) => {
      const marks = embedded<
        Array<{
          attendance: AttendanceStatus;
          participation_score: number;
          classwork_score: number;
        }>
      >(session.register_entries);
      // A Sunday nobody touched is not history worth listing.
      if (marks.length === 0) return [];

      let present = 0;
      let absent = 0;
      let scoreSum = 0;

      for (const entry of marks) {
        // Late folds into present: punctuality lives on the register and in the score.
        if (entry.attendance === 'absent') absent += 1;
        else present += 1;

        scoreSum += sessionScore({
          attendance: entry.attendance,
          participation: entry.participation_score,
          classwork: entry.classwork_score,
        });
      }

      return [
        {
          session: toClassSession(session),
          present,
          absent,
          // An embedded count arrives as a one-element list, `[{ count }]`.
          visitors:
            embedded<Array<{ count: number }>>(session.visitor_attendance)[0]?.count ?? 0,
          averageScore: scoreSum / marks.length,
          unmarked: Math.max(0, enrolledOn(session.session_date) - marks.length),
        },
      ];
    })
    .sort((a, b) => b.session.sessionDate.localeCompare(a.session.sessionDate));
}

/**
 * Students and visitors already holding a phone or email being entered for someone new.
 *
 * Runs through a SECURITY DEFINER function rather than querying the tables: a teacher only sees
 * their own class under RLS, so a direct query would miss a match in another class and report no
 * duplicates when there is one.
 */
/**
 * The enrolled student holding this name, if any.
 *
 * Through an RPC rather than a query for the reason `find_contact_matches` is: RLS scopes a teacher
 * to their own class, so a direct select would report no match for a student sitting in Adults B —
 * the exact case this is meant to catch.
 */
export async function findNameMatch(
  client: Client,
  fullName: string,
  excludeStudentId?: Uuid,
): Promise<NameMatch | null> {
  const name = fullName.trim();
  if (name === '') return null;

  const { data, error } = await client.rpc('enrolled_name_match', {
    p_full_name: name,
    p_exclude_student: excludeStudentId ?? null,
  });

  if (error !== null) throw new RepositoryError('Checking that name', error);

  const rows = (data ?? []) as Array<{
    student_id: string;
    full_name: string;
    class_name: string;
  }>;
  const row = rows[0];
  if (row === undefined) return null;

  return { studentId: row.student_id, fullName: row.full_name, className: row.class_name };
}

export async function findContactMatches(
  client: Client,
  input: {
    phone?: string | null;
    email?: string | null;
    excludeStudentId?: Uuid;
    excludeVisitorId?: Uuid;
  },
): Promise<ContactMatch[]> {
  const phone = input.phone?.trim() ?? '';
  const email = input.email?.trim() ?? '';
  // Nothing to match on: most students have neither detail recorded, and asking would cost a round
  // trip to be told so.
  if (phone === '' && email === '') return [];

  const { data, error } = await client.rpc('find_contact_matches', {
    p_phone: phone === '' ? null : phone,
    p_email: email === '' ? null : email,
    p_exclude_student: input.excludeStudentId ?? null,
    p_exclude_visitor: input.excludeVisitorId ?? null,
  });

  if (error !== null) throw new RepositoryError('Checking for a duplicate', error);

  return embedded<
    Array<{ kind: string; id: string; full_name: string; field: string; class_name: string | null }>
  >(data).map((row) => ({
    kind: row.kind === 'visitor' ? 'visitor' : 'student',
    id: row.id,
    fullName: row.full_name,
    field: row.field === 'phone' ? 'phone' : 'email',
    className: row.class_name,
  }));
}
