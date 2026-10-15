import type {
  Category,
  ClassSession,
  DateOnly,
  Quarter,
  SchoolYear,
  Uuid,
} from '@/lib/data/types';
import type {
  ClassWithContext,
  RosterRow,
  ClassSummary,
  SessionBootstrap,
  SessionUser,
} from '@/lib/data/repository';
import {
  toCategory,
  toClass,
  toClassAssignment,
  toClassSession,
  toEnrollment,
  toProfile,
  toQuarter,
  toRegisterEntry,
  toSchoolYear,
  toStudent,
} from '@/lib/supabase/mappers';
import {
  embedded,
  unwrap,
  unwrapMaybe,
  RepositoryError,
  type Client,
  type Row,
} from '@/lib/supabase/typed';
import { sessionScore } from '@/lib/domain/scoring';
import { cachedRead, seedCachedRead } from './shared';

/**
 * Reads shared by most screens. Every query goes through RLS, so a workforce member's results are
 * already scoped to their class without the query saying so.
 */

export async function getSessionUser(client: Client): Promise<SessionUser | null> {
  const { data: auth } = await client.auth.getUser();
  const authUserId: string | undefined = auth.user?.id;
  if (authUserId === undefined) return null;

  const profile = unwrapMaybe(
    await client.from('profiles').select('*').eq('auth_user_id', authUserId).maybeSingle(),
    'Loading your profile',
  );
  if (profile === null) return null;

  const roles = unwrap(
    await client.from('profile_roles').select('role').eq('profile_id', profile.id),
    'Loading your roles',
  );

  // Assignment is scoped to the active year: a past year's class must not grant access now.
  const assignment = unwrapMaybe(
    await client
      .from('class_assignments')
      .select('*, school_years!inner(status)')
      .eq('profile_id', profile.id)
      .eq('school_years.status', 'active')
      .maybeSingle(),
    'Loading your class assignment',
  );

  return {
    profile: toProfile(profile),
    roles: roles.map((row) => row.role),
    assignment: assignment === null ? null : toClassAssignment(assignment),
  };
}

/**
 * Everything the shell needs to render, in one round trip.
 *
 * The seven reads this replaces were each waiting on an id the previous one returned — profile,
 * then roles, then assignment, then the year, then that year's class and quarter — so they could
 * not be parallelised, only merged. At ~185ms a trip that was over a second of latency before any
 * screen could start its own queries, and it was paid again on every navigation.
 *
 * Falls back to the separate queries when the RPC is missing, so a deployment that has not run
 * migration 0017 yet still works rather than showing everyone an empty account.
 */
export async function getSessionBootstrap(
  client: Client,
  on: DateOnly,
): Promise<SessionBootstrap | null> {
  const { data, error } = await client.rpc('session_bootstrap', { on_date: on });

  if (error !== null) {
    // PGRST202 is "function not found" — the migration has not been applied.
    if (error.code === 'PGRST202') return bootstrapByParts(client, on);
    throw new RepositoryError('Loading your account', error);
  }

  // Through `unknown`: the RPC is typed as `Json`, which is structurally unrelated to the shape the
  // function actually composes.
  const payload = data as unknown as BootstrapPayload | null;
  // No profile row: the account exists in Auth but nothing is linked to it.
  if (payload === null || payload.profile === null) return null;

  const assignedClass = payload.assigned_class;
  const year = payload.year === null ? null : toSchoolYear(payload.year);

  // The screens still ask for the year through `getActiveSchoolYear`; filing it here means that ask
  // is answered from memory rather than costing the round trip this call just avoided.
  seedCachedRead(client, 'activeSchoolYear', year);

  return {
    user: {
      profile: toProfile(payload.profile),
      roles: payload.roles,
      assignment: payload.assignment === null ? null : toClassAssignment(payload.assignment),
    },
    year,
    quarter: payload.quarter === null ? null : toQuarter(payload.quarter),
    assignedClass:
      assignedClass === null || assignedClass === undefined
        ? null
        : {
            class: toClass(assignedClass.class),
            category: toCategory(assignedClass.category),
            // The RPC counts enrolment in SQL rather than returning the rows to be counted here.
            enrolledCount: assignedClass.enrolled_count,
            // Not returned: the shell shows the class name, and the roster of who else teaches it
            // is only read on the class screen, which fetches it there.
            assignments: [],
          },
  };
}

/** The shape `session_bootstrap` returns. Snake_case, because the mappers take raw rows. */
interface BootstrapPayload {
  profile: Row<'profiles'> | null;
  roles: SessionUser['roles'];
  assignment: Row<'class_assignments'> | null;
  assigned_class: {
    class: Row<'classes'>;
    category: Row<'categories'>;
    enrolled_count: number;
  } | null;
  year: Row<'school_years'> | null;
  quarter: Row<'quarters'> | null;
}

/** The pre-RPC path, kept only so an un-migrated database still loads. */
async function bootstrapByParts(
  client: Client,
  on: DateOnly,
): Promise<SessionBootstrap | null> {
  const user = await getSessionUser(client);
  if (user === null) return null;

  const [year, assignedClass] = await Promise.all([
    getActiveSchoolYear(client),
    user.assignment === null
      ? Promise.resolve(null)
      : getClass(client, user.assignment.classId).catch(() => null),
  ]);

  return {
    user,
    year,
    quarter: year === null ? null : await getCurrentQuarter(client, year.id, on).catch(() => null),
    assignedClass,
  };
}

/**
 * Cached: nearly every screen awaits this before it can issue any other query, so it is the one read
 * that is always on the critical path. It changes a few times a year, and the cache expires in
 * seconds, so activating a new year still takes effect straight away.
 */
export async function getActiveSchoolYear(client: Client): Promise<SchoolYear | null> {
  return cachedRead(client, 'activeSchoolYear', async () => {
    const row = unwrapMaybe(
      await client.from('school_years').select('*').eq('status', 'active').maybeSingle(),
      'Loading the active school year',
    );

    return row === null ? null : toSchoolYear(row);
  });
}

export async function listSchoolYears(client: Client): Promise<SchoolYear[]> {
  const rows = unwrap(
    await client.from('school_years').select('*').order('starts_on', { ascending: false }),
    'Loading school years',
  );

  return rows.map(toSchoolYear);
}

/** Cached: the quarter calendar is fixed once the year is set up, and several screens chain off it. */
export async function listQuarters(client: Client, schoolYearId: Uuid): Promise<Quarter[]> {
  return cachedRead(client, `quarters:${schoolYearId}`, async () => {
    const rows = unwrap(
      await client
        .from('quarters')
        .select('*')
        .eq('school_year_id', schoolYearId)
        .order('ordinal'),
      'Loading quarters',
    );

    return rows.map(toQuarter);
  });
}

export async function getCurrentQuarter(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<Quarter | null> {
  const quarters = await listQuarters(client, schoolYearId);
  const match = quarters.find((quarter) => quarter.startsOn <= on && on <= quarter.endsOn);

  // Before the year opens there is no current quarter; screens show a distinct state for that.
  return match ?? null;
}

/** Cached: the five age categories are fixed reference data that no screen writes. */
export async function listCategories(client: Client): Promise<Category[]> {
  return cachedRead(client, 'categories', async () => {
    const rows = unwrap(
      await client.from('categories').select('*').order('display_order'),
      'Loading categories',
    );

    return rows.map(toCategory);
  });
}

export async function listClasses(
  client: Client,
  schoolYearId: Uuid,
  categoryId?: Uuid,
  options: { includeArchived?: boolean } = {},
): Promise<ClassWithContext[]> {
  let query = client
    .from('classes')
    .select('*, categories!inner(*)')
    .eq('school_year_id', schoolYearId)
    .order('name');

  // Every pick list and count wants the classes that are running. The Classes screen asks for the
  // archived ones too, to show them and offer them back.
  if (options.includeArchived !== true) query = query.eq('is_archived', false);
  if (categoryId !== undefined) query = query.eq('category_id', categoryId);

  const rows = unwrap(await query, 'Loading classes');
  const classIds = rows.map((row) => row.id);
  if (classIds.length === 0) return [];

  // Two extra queries rather than one per class: a category has a handful of classes, and this
  // keeps the request count flat as the school grows.
  const [assignments, enrolments] = await Promise.all([
    client.from('class_assignments').select('*, profiles!inner(*)').in('class_id', classIds),
    client.from('enrollments').select('class_id').in('class_id', classIds).is('ended_on', null),
  ]);

  const assignmentRows = unwrap(assignments, 'Loading class workforce');
  const enrolmentRows = unwrap(enrolments, 'Counting enrolment');

  return rows.map((row) => ({
    class: toClass(row),
    category: toCategory(embedded<Row<'categories'>>(row.categories)),
    assignments: assignmentRows
      .filter((entry) => entry.class_id === row.id)
      .map((entry) => ({
        assignment: toClassAssignment(embedded<Row<'class_assignments'>>(entry)),
        profile: toProfile(embedded<Row<'profiles'>>(entry.profiles)),
      })),
    enrolledCount: enrolmentRows.filter((entry) => entry.class_id === row.id).length,
  }));
}

export async function getClass(client: Client, classId: Uuid): Promise<ClassWithContext | null> {
  const row = unwrapMaybe(
    await client.from('classes').select('*, categories!inner(*)').eq('id', classId).maybeSingle(),
    'Loading the class',
  );
  if (row === null) return null;

  const [assignments, enrolments] = await Promise.all([
    client.from('class_assignments').select('*, profiles!inner(*)').eq('class_id', classId),
    client.from('enrollments').select('id').eq('class_id', classId).is('ended_on', null),
  ]);

  return {
    class: toClass(row),
    category: toCategory(embedded<Row<'categories'>>(row.categories)),
    assignments: unwrap(assignments, 'Loading class workforce').map((entry) => ({
      assignment: toClassAssignment(embedded<Row<'class_assignments'>>(entry)),
      profile: toProfile(embedded<Row<'profiles'>>(entry.profiles)),
    })),
    enrolledCount: unwrap(enrolments, 'Counting enrolment').length,
  };
}

export async function listQuarterSessions(
  client: Client,
  classId: Uuid,
  quarterId: Uuid,
): Promise<ClassSession[]> {
  const rows = unwrap(
    await client
      .from('class_sessions')
      .select('*')
      .eq('class_id', classId)
      .eq('quarter_id', quarterId)
      .order('week_ordinal'),
    'Loading the quarter calendar',
  );

  return rows.map(toClassSession);
}

export async function getClassSession(
  client: Client,
  classSessionId: Uuid,
): Promise<ClassSession | null> {
  const row = unwrapMaybe(
    await client.from('class_sessions').select('*').eq('id', classSessionId).maybeSingle(),
    'Loading the session',
  );

  return row === null ? null : toClassSession(row);
}

export async function getSessionForDate(
  client: Client,
  classId: Uuid,
  on: DateOnly,
): Promise<ClassSession | null> {
  const row = unwrapMaybe(
    await client
      .from('class_sessions')
      .select('*')
      .eq('class_id', classId)
      .eq('session_date', on)
      .maybeSingle(),
    'Loading that Sunday',
  );

  return row === null ? null : toClassSession(row);
}

export async function getRoster(client: Client, classSessionId: Uuid): Promise<RosterRow[]> {
  const { rows } = await rosterAndSession(client, classSessionId);
  return rows;
}

/**
 * The roster and the session it belongs to, in two round trips rather than three.
 *
 * The roster needs the session's `class_id` before it can ask for enrolments, so that read is
 * genuinely sequential. What was wasteful was `getClassSummary` calling `getRoster` and then
 * fetching the same session again for the offering — a third trip for a row already in hand.
 */
async function rosterAndSession(
  client: Client,
  classSessionId: Uuid,
): Promise<{ rows: RosterRow[]; session: ClassSession | null }> {
  const session = await getClassSession(client, classSessionId);
  if (session === null) return { rows: [], session: null };

  const [enrolments, entries] = await Promise.all([
    client
      .from('enrollments')
      .select('*, students!inner(*)')
      .eq('class_id', session.classId)
      .is('ended_on', null),
    client.from('register_entries').select('*').eq('class_session_id', classSessionId),
  ]);

  const entryRows = unwrap(entries, 'Loading the register');

  const rows = unwrap(enrolments, 'Loading the roster')
    .map((row) => ({
      student: toStudent(embedded<Row<'students'>>(row.students)),
      enrollment: toEnrollment(embedded<Row<'enrollments'>>(row)),
      entry:
        entryRows
          .filter((entry) => entry.student_id === row.student_id)
          .map(toRegisterEntry)[0] ?? null,
    }))
    .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));

  return { rows, session };
}

export async function getClassSummary(
  client: Client,
  classSessionId: Uuid,
): Promise<ClassSummary> {
  const { rows: roster, session } = await rosterAndSession(client, classSessionId);

  const counts = { present: 0, late: 0, absent: 0 };
  let scoreSum = 0;
  let recorded = 0;

  for (const row of roster) {
    if (row.entry === null) continue;

    counts[row.entry.attendance] += 1;
    scoreSum += sessionScore({
      attendance: row.entry.attendance,
      participation: row.entry.participationScore,
      classwork: row.entry.classworkScore,
    });
    recorded += 1;
  }

  return {
    ...counts,
    unrecorded: roster.length - recorded,
    averageScore: recorded === 0 ? 0 : scoreSum / recorded,
    offeringAmount: session?.offeringAmount ?? null,
  };
}
