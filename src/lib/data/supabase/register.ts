import type {
  AttendanceStatus,
  CategoryCode,
  ClassSession,
  DateOnly,
  RegisterEntry,
  Student,
  Uuid,
  Visitor,
  VisitorAttendance,
} from '@/lib/data/types';
import type {
  CreateVisitorInput,
  SaveRegisterEntryInput,
  SaveVisitorAttendanceInput,
  UpdateVisitorInput,
  VisitorRecord,
  VisitorRosterRow,
} from '@/lib/data/repository';
import {
  toClassSession,
  toRegisterEntry,
  toVisitor,
  toVisitorAttendance,
} from '@/lib/supabase/mappers';
import {
  embedded,
  unwrap,
  unwrapMaybe,
  type Client,
  type Row,
  type Update,
} from '@/lib/supabase/typed';
import { getClassSession } from './core';
import { CONVERSION_THRESHOLD, requireActingProfileId, scoresFor } from './shared';
import { createStudent } from './students';

export async function saveRegisterEntry(
  client: Client,
  input: SaveRegisterEntryInput,
): Promise<RegisterEntry> {
  const { participation, classwork } = scoresFor(
    input.attendance,
    input.participationScore,
    input.classworkScore,
  );
  const recordedBy = await requireActingProfileId(client);

  // Upsert on the natural key: one entry per student per session, enforced by a unique index.
  const row = unwrap(
    await client
      .from('register_entries')
      .upsert(
        {
          class_session_id: input.classSessionId,
          student_id: input.studentId,
          attendance: input.attendance,
          participation_score: participation,
          classwork_score: classwork,
          recorded_by: recordedBy,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'class_session_id,student_id' },
      )
      .select('*')
      .single(),
    'Saving the register entry',
  );

  return toRegisterEntry(row);
}

export async function saveSessionOffering(
  client: Client,
  classSessionId: Uuid,
  amount: number | null,
): Promise<ClassSession> {
  if (amount !== null && amount < 0) throw new Error('Offering cannot be negative.');

  const row = unwrap(
    await client
      .from('class_sessions')
      .update({ offering_amount: amount })
      .eq('id', classSessionId)
      .select('*')
      .single(),
    'Saving the offering',
  );

  return toClassSession(row);
}

export async function listSessionVisitors(
  client: Client,
  classSessionId: Uuid,
  known?: Pick<ClassSession, 'classId' | 'sessionDate'>,
): Promise<VisitorRosterRow[]> {
  const session = known ?? (await getClassSession(client, classSessionId));
  if (session === null) return [];

  /*
   * Every mark for these visitors comes embedded, not just this session's: the conversion count spans
   * all Sundays. It used to be a separate query naming each visitor, which could only be sent once
   * the visitors had arrived — with the session lookup, three round trips one after the other on the
   * register, and now one when the screen passes the session it already holds.
   */
  const visitors = unwrap(
    await client
      .from('visitors')
      .select('*, visitor_attendance(*)')
      .eq('class_id', session.classId)
      .is('converted_student_id', null)
      .lte('first_seen_on', session.sessionDate)
      .order('first_seen_on', { ascending: false }),
    'Loading visitors',
  );

  return visitors.map((row) => {
    const marks = embedded<Array<Row<'visitor_attendance'>>>(row.visitor_attendance);
    const attended = marks.filter((entry) => entry.attendance !== 'absent').length;
    const forSession = marks.find((entry) => entry.class_session_id === classSessionId);

    return {
      visitor: toVisitor(row),
      attendance: forSession === undefined ? null : toVisitorAttendance(forSession),
      attendedCount: attended,
      isConvertible: attended >= CONVERSION_THRESHOLD,
    };
  });
}

export async function addVisitor(client: Client, input: CreateVisitorInput): Promise<Visitor> {
  const session = unwrapMaybe(
    await client
      .from('class_sessions')
      .select('session_date, classes!inner(school_year_id)')
      .eq('id', input.classSessionId)
      .maybeSingle(),
    'Loading the session',
  );
  if (session === null) throw new Error('That Sunday could not be found.');

  const recordedBy = await requireActingProfileId(client);
  const schoolYearId = embedded<{ school_year_id: Uuid }>(session.classes).school_year_id;

  const visitor = unwrap(
    await client
      .from('visitors')
      .insert({
        class_id: input.classId,
        school_year_id: schoolYearId,
        full_name: input.fullName,
        phone: input.phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        gender: input.gender ?? null,
        heard_from: input.heardFrom ?? null,
        invited_by: input.invitedBy ?? null,
        first_seen_on: session.session_date,
        recorded_by: recordedBy,
      })
      .select('*')
      .single(),
    'Adding the visitor',
  );

  // Capturing a visitor records them present on the Sunday they were seen.
  unwrap(
    await client
      .from('visitor_attendance')
      .insert({
        visitor_id: visitor.id,
        class_session_id: input.classSessionId,
        attendance: 'present',
        participation_score: 0,
        classwork_score: 0,
        recorded_by: recordedBy,
      })
      .select('id')
      .single(),
    'Marking the visitor present',
  );

  return toVisitor(visitor);
}

export async function updateVisitor(
  client: Client,
  visitorId: Uuid,
  input: UpdateVisitorInput,
): Promise<Visitor> {
  const patch: Update<'visitors'> = {};
  if (input.fullName !== undefined) patch.full_name = input.fullName;
  if (input.gender !== undefined) patch.gender = input.gender;
  if (input.phone !== undefined) patch.phone = input.phone;
  if (input.email !== undefined) patch.email = input.email;
  if (input.address !== undefined) patch.address = input.address;
  if (input.heardFrom !== undefined) patch.heard_from = input.heardFrom;
  if (input.invitedBy !== undefined) patch.invited_by = input.invitedBy;

  if (Object.keys(patch).length === 0) {
    const current = unwrap(
      await client.from('visitors').select('*').eq('id', visitorId).single(),
      'Loading the visitor',
    );
    return toVisitor(current);
  }

  const row = unwrap(
    await client.from('visitors').update(patch).eq('id', visitorId).select('*').single(),
    'Saving the visitor',
  );

  return toVisitor(row);
}

export async function saveVisitorAttendance(
  client: Client,
  input: SaveVisitorAttendanceInput,
): Promise<VisitorAttendance> {
  const { participation, classwork } = scoresFor(
    input.attendance,
    input.participationScore,
    input.classworkScore,
  );
  const recordedBy = await requireActingProfileId(client);

  const row = unwrap(
    await client
      .from('visitor_attendance')
      .upsert(
        {
          visitor_id: input.visitorId,
          class_session_id: input.classSessionId,
          attendance: input.attendance,
          participation_score: participation,
          classwork_score: classwork,
          recorded_by: recordedBy,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'visitor_id,class_session_id' },
      )
      .select('*')
      .single(),
    'Saving the visitor mark',
  );

  return toVisitorAttendance(row);
}

/**
 * Enrols a visitor as a student and links the two records, so the profile can show where they came
 * from. Gender defaults to male only because the column is required and a visitor's may be unknown;
 * the workforce corrects it on the student's profile.
 */
export async function convertVisitorToStudent(
  client: Client,
  visitorId: Uuid,
  classId: Uuid,
): Promise<Student> {
  const visitor = unwrapMaybe(
    await client.from('visitors').select('*').eq('id', visitorId).maybeSingle(),
    'Loading the visitor',
  );
  if (visitor === null) throw new Error('That visitor could not be found.');
  if (visitor.converted_student_id !== null) {
    throw new Error('That visitor has already been enrolled.');
  }

  const cls = unwrapMaybe(
    await client
      .from('classes')
      .select('id, categories!inner(code)')
      .eq('id', classId)
      .maybeSingle(),
    'Loading the class',
  );
  if (cls === null) throw new Error('That class could not be found.');

  const category = embedded<{ code: CategoryCode }>(cls.categories);

  const student = await createStudent(
    client,
    {
      fullName: visitor.full_name,
      gender: visitor.gender ?? 'male',
      categoryCode: category.code,
      phone: visitor.phone,
      email: visitor.email,
      address: visitor.address,
    },
    classId,
    visitorId,
  );

  unwrap(
    await client
      .from('visitors')
      .update({ converted_student_id: student.id })
      .eq('id', visitorId)
      .select('id')
      .single(),
    'Linking the visitor to the student',
  );

  return student;
}

export async function listClassVisitors(
  client: Client,
  classId: Uuid,
): Promise<VisitorRecord[]> {
  // Their marks embedded, rather than asked for afterwards by naming every visitor: one round trip
  // instead of two, on the class's landing screen and its roster.
  const visitors = unwrap(
    await client
      .from('visitors')
      .select('*, visitor_attendance(attendance)')
      .eq('class_id', classId),
    'Loading visitors',
  );

  return visitors
    .map((row) => {
      const marks = embedded<Array<{ attendance: AttendanceStatus }>>(row.visitor_attendance);
      const attended = marks.filter((entry) => entry.attendance !== 'absent').length;

      return {
        visitor: toVisitor(row),
        attendedCount: attended,
        sessionsMarked: marks.length,
        isConvertible: attended >= CONVERSION_THRESHOLD && row.converted_student_id === null,
      };
    })
    .sort((a, b) => b.attendedCount - a.attendedCount);
}

/** Visitors marked present or late on a set of sessions, for the class history counts. */
export async function visitorCountsBySession(
  client: Client,
  sessionIds: readonly Uuid[],
): Promise<Map<Uuid, number>> {
  const counts = new Map<Uuid, number>();
  if (sessionIds.length === 0) return counts;

  const rows = unwrap(
    await client
      .from('visitor_attendance')
      .select('class_session_id')
      .in('class_session_id', sessionIds as Uuid[])
      .neq('attendance', 'absent'),
    'Counting visitors',
  );

  for (const row of rows) {
    counts.set(row.class_session_id, (counts.get(row.class_session_id) ?? 0) + 1);
  }
  return counts;
}

export async function sessionDateFor(
  client: Client,
  classSessionId: Uuid,
): Promise<DateOnly | null> {
  const row = unwrapMaybe(
    await client
      .from('class_sessions')
      .select('session_date')
      .eq('id', classSessionId)
      .maybeSingle(),
    'Loading the session',
  );
  return row?.session_date ?? null;
}
