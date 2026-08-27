import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { SupabaseRepository } from './repository';
import type { Client } from '@/lib/supabase/typed';
import type { ClassWithContext, SessionUser } from '@/lib/data/repository';
import type { ClassSession, PrepSession, Quarter, SchoolYear } from '@/lib/data/types';

/**
 * Runs the repository against a real database. Skipped unless SBS_INTEGRATION is set, because it
 * needs credentials and it writes rows:
 *
 *   SBS_INTEGRATION=1 SBS_TEST_PHONE=08000000000 SBS_TEST_PASSWORD=… npx vitest run integration
 *
 * Point it at staging only. Reads prove the queries are shaped correctly; the writes prove the
 * insert paths the register depends on, which no read can.
 */

function loadEnv(path: string): Record<string, string> {
  const values: Record<string, string> = {};
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (match?.[1] === undefined || match[2] === undefined) continue;
      const value = match[2].trim().replace(/^["']|["']$/g, '');
      if (value !== '') values[match[1]] = value;
    }
  } catch {
    // No file: fall back to the ambient environment.
  }
  return values;
}

const env = { ...loadEnv('.env.local'), ...process.env };
const enabled = env.SBS_INTEGRATION === '1';

const TODAY = new Date().toISOString().slice(0, 10);

/** Real round trips to a hosted database; the default 5s is not a meaningful budget for them. */
const TIMEOUT = 30_000;

describe.skipIf(!enabled)('SupabaseRepository against a real database', () => {
  let repository: SupabaseRepository;
  let user: SessionUser | null;
  let year: SchoolYear | null;
  let quarter: Quarter | null;
  let cls: ClassWithContext | undefined;
  let session: ClassSession | undefined;
  let nextPrep: PrepSession | null;
  /** Everything created here, so a run leaves the roster as it found it. */
  const created: { students: string[]; visitors: string[] } = { students: [], visitors: [] };

  beforeAll(async () => {
    const url = env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const phone = (env.SBS_TEST_PHONE ?? '').replace(/\D/g, '');
    const password = env.SBS_TEST_PASSWORD ?? '';

    // The phone-to-email lookup needs the service role, exactly as the sign-in route does.
    const lookup = (await fetch(`${url}/rest/v1/profiles?phone=eq.${phone}&select=email`, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY!}`,
      },
    }).then((response) => response.json())) as Array<{ email: string }>;

    const email = lookup[0]?.email;
    if (email === undefined) throw new Error(`No account for ${phone}`);

    const grant = (await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).then((response) => response.json())) as { access_token?: string };

    if (grant.access_token === undefined) throw new Error('Sign-in failed');

    // Carrying the user's token means every query below is subject to their policies.
    //
    // The transport stub is only there because `createClient` builds a realtime client eagerly and
    // Node 20 has no global WebSocket. Nothing here subscribes, so it is never called.
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${grant.access_token}` } },
      realtime: { transport: (() => undefined) as never },
    }) as unknown as Client;

    repository = new SupabaseRepository(client);

    user = await repository.getSessionUser();
    year = await repository.getActiveSchoolYear();
    if (year === null) throw new Error('No active school year: run setup-school-year first');

    quarter = await repository.getCurrentQuarter(year.id, TODAY);
    const classes = await repository.listClasses(year.id);
    cls = classes[0];
    nextPrep = await repository.getNextPrepSession(year.id, TODAY);

    if (cls !== undefined && quarter !== null) {
      const sessions = await repository.listQuarterSessions(cls.class.id, quarter.id);
      session = sessions[0];
    }
  });

  afterAll(async () => {
    // The service role, not the repository: these rows carry register entries and the repository
    // rightly refuses to erase those. Without this, every run leaves students on the real roster.
    const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
      realtime: { transport: (() => undefined) as never },
    });

    // Visitors first: a converted visitor references the student row.
    if (created.visitors.length > 0) {
      await admin.from('visitors').delete().in('id', created.visitors);
    }
    if (created.students.length > 0) {
      await admin.from('students').delete().in('id', created.students);
    }
  });

  it('resolves the signed-in user through RLS', () => {
    expect(user).not.toBeNull();
    expect(user?.profile.fullName.length).toBeGreaterThan(0);
    expect(user?.roles.length).toBeGreaterThan(0);
  });

  it('reads the school year, quarters and classes', async () => {
    expect(year?.status).toBe('active');
    expect(await repository.listSchoolYears()).not.toHaveLength(0);
    expect(await repository.listQuarters(year!.id)).toHaveLength(4);
    expect(await repository.listCategories()).toHaveLength(4);
    expect(cls).toBeDefined();
  });

  it('builds the admin overview', async () => {
    const overview = await repository.getAdminOverview(TODAY);

    expect(overview).not.toBeNull();
    expect(overview?.year.id).toBe(year?.id);
    expect(overview?.registersDue).toBeGreaterThan(0);
    // Every class either has its register complete or is listed as outstanding.
    expect(
      (overview?.registersComplete ?? 0) + (overview?.outstandingClasses.length ?? 0),
    ).toBeLessThanOrEqual(overview?.registersDue ?? 0);
    expect(overview?.enrolmentByCategory).toHaveLength(4);
  });

  it('reads the register for a Sunday', async () => {
    expect(session).toBeDefined();

    const roster = await repository.getRoster(session!.id);
    const summary = await repository.getClassSummary(session!.id);

    // The summary must account for every student on the roster, marked or not.
    expect(summary.present + summary.late + summary.absent + summary.unrecorded).toBe(roster.length);
  });

  it('reads the register grid and quarter summary', async () => {
    const grid = await repository.getRegisterGrid(cls!.class.id, quarter!.id, TODAY);
    const summary = await repository.getQuarterClassSummary(cls!.class.id, quarter!.id, TODAY);

    // Every row has one cell per Sunday shown, or the grid would not line up.
    for (const row of grid.rows) {
      expect(row.entries).toHaveLength(grid.sessions.length);
    }
    expect(summary.sessionsRecorded).toBeLessThanOrEqual(summary.sessionsTotal);
  });

  it('reads the workforce and prep state', async () => {
    const rows = await repository.listWorkforceRows(year!.id);
    expect(await repository.listPrepSessions(year!.id)).not.toHaveLength(0);
    expect(nextPrep).not.toBeNull();

    for (const row of rows) {
      // Used passes can never exceed the allowance, and an exempt worker has neither.
      expect(row.standing.used).toBeLessThanOrEqual(row.standing.allowance);
      if (row.standing.isExempt) expect(row.standing.allowance).toBe(0);
    }

    const access = await repository.getPrepRoomAccess(user!.profile.id, nextPrep!.id);
    expect(access).not.toBeNull();
  });

  it('enrols a student, marks them, and removes them', async () => {
    const stamp = String(Date.now()).slice(-6);

    const student = await repository.createStudent(
      { fullName: `Integration Student ${stamp}`, gender: 'female', categoryCode: cls!.category.code },
      cls!.class.id,
    );
    created.students.push(student.id);

    expect(student.studentCode).toMatch(/^SBS-\d{4}-[A-Z]+-\d{4}$/);
    expect(await repository.getStudent(student.id)).not.toBeNull();

    const detail = await repository.getStudentDetail(student.id);
    expect(detail?.currentClass?.id).toBe(cls!.class.id);
    expect(detail?.quarterTotals).toHaveLength(4);

    const entry = await repository.saveRegisterEntry({
      classSessionId: session!.id,
      studentId: student.id,
      attendance: 'present',
      participationScore: 15,
      classworkScore: 10,
    });
    expect(entry.participationScore).toBe(15);

    // Re-saving the same student and Sunday must update rather than duplicate.
    const again = await repository.saveRegisterEntry({
      classSessionId: session!.id,
      studentId: student.id,
      attendance: 'late',
      participationScore: 12,
      classworkScore: 8,
    });
    expect(again.id).toBe(entry.id);
    expect(again.attendance).toBe('late');

    // Marking absent must clear the scores: the database rejects an absentee carrying marks.
    const absent = await repository.saveRegisterEntry({
      classSessionId: session!.id,
      studentId: student.id,
      attendance: 'absent',
      participationScore: 15,
      classworkScore: 10,
    });
    expect(absent.participationScore).toBe(0);
    expect(absent.classworkScore).toBe(0);

    const totals = await repository.getStudentTotals(student.id);
    expect(totals.sessionsRecorded).toBe(1);

    const ended = await repository.removeFromClass(student.id, cls!.class.id, 'moved_category');
    expect(ended.endedOn).not.toBeNull();
    expect(ended.endReason).toBe('moved_category');
  });

  it('records a visitor and converts them to a student', async () => {
    const stamp = String(Date.now()).slice(-6);

    const visitor = await repository.addVisitor({
      classId: cls!.class.id,
      classSessionId: session!.id,
      fullName: `Integration Visitor ${stamp}`,
      gender: 'male',
    });
    created.visitors.push(visitor.id);

    // Capturing a visitor marks them present on the Sunday they were seen.
    const onRegister = await repository.listSessionVisitors(session!.id);
    const mine = onRegister.find((row) => row.visitor.id === visitor.id);
    expect(mine?.attendance?.attendance).toBe('present');
    expect(mine?.attendedCount).toBe(1);

    await repository.saveVisitorAttendance({
      visitorId: visitor.id,
      classSessionId: session!.id,
      attendance: 'late',
      participationScore: 8,
      classworkScore: 5,
    });

    const student = await repository.convertVisitorToStudent(visitor.id, cls!.class.id);
    created.students.push(student.id);
    expect(student.convertedFromVisitorId).toBe(visitor.id);

    // Converting twice would create a second student record for one person.
    await expect(
      repository.convertVisitorToStudent(visitor.id, cls!.class.id),
    ).rejects.toThrow();

    await repository.removeFromClass(student.id, cls!.class.id, 'moved_category');
  });

  it('saves the offering and refuses a negative amount', async () => {
    const saved = await repository.saveSessionOffering(session!.id, 12_500);
    expect(saved.offeringAmount).toBe(12_500);

    await expect(repository.saveSessionOffering(session!.id, -1)).rejects.toThrow();

    const cleared = await repository.saveSessionOffering(session!.id, null);
    expect(cleared.offeringAmount).toBeNull();
  });


  it('ranks students without losing or duplicating anyone', async () => {
    const rankings = await repository.listScoreRankings({ classId: cls!.class.id });
    const ids = new Set(rankings.map((row) => row.student.id));

    expect(ids.size).toBe(rankings.length);
    for (const [index, row] of rankings.entries()) {
      expect(row.rank).toBeLessThanOrEqual(index + 1);
    }
  });
}, { timeout: TIMEOUT });

describe.skipIf(!enabled)('Archiving and deleting a student', () => {
  let repository: SupabaseRepository;
  let year: SchoolYear;
  let cls: ClassWithContext;
  let session: ClassSession;
  /** Marked, so the repository will not erase it; removed with the service role afterwards. */
  let keptStudentId: string | null = null;

  beforeAll(async () => {
    const url = env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY!;

    const lookup = (await fetch(
      `${url}/rest/v1/profiles?phone=eq.${(env.SBS_TEST_PHONE ?? '').replace(/\D/g, '')}&select=email`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
    ).then((response) => response.json())) as Array<{ email: string }>;

    const grant = (await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lookup[0]!.email, password: env.SBS_TEST_PASSWORD }),
    }).then((response) => response.json())) as { access_token?: string };

    repository = new SupabaseRepository(
      createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${grant.access_token!}` } },
        realtime: { transport: (() => undefined) as never },
      }) as unknown as Client,
    );

    year = (await repository.getActiveSchoolYear())!;
    cls = (await repository.listClasses(year.id))[0]!;
    const quarter = (await repository.getCurrentQuarter(year.id, TODAY))!;
    session = (await repository.listQuarterSessions(cls.class.id, quarter.id))[0]!;
  });

  afterAll(async () => {
    if (keptStudentId === null) return;

    const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
      realtime: { transport: (() => undefined) as never },
    });
    await admin.from('students').delete().eq('id', keptStudentId);
  });

  it('deletes a student who has no records', async () => {
    const student = await repository.createStudent(
      { fullName: `Delete Me ${Date.now()}`, gender: 'male', categoryCode: cls.category.code },
      cls.class.id,
    );

    expect(await repository.countStudentRecords(student.id)).toBe(0);
    await repository.deleteStudent(student.id);
    expect(await repository.getStudent(student.id)).toBeNull();
  });

  it('refuses to delete a student who has been marked', async () => {
    const student = await repository.createStudent(
      { fullName: `Keep Me ${Date.now()}`, gender: 'female', categoryCode: cls.category.code },
      cls.class.id,
    );
    keptStudentId = student.id;

    await repository.saveRegisterEntry({
      classSessionId: session.id,
      studentId: student.id,
      attendance: 'present',
      participationScore: 12,
      classworkScore: 9,
    });

    expect(await repository.countStudentRecords(student.id)).toBe(1);
    // Scores decide prizes, so a marked student cannot be erased by a misclick.
    await expect(repository.deleteStudent(student.id)).rejects.toThrow(/recorded Sunday/);
    expect(await repository.getStudent(student.id)).not.toBeNull();

    // Archiving is the answer instead: hidden from rosters, marks kept.
    const archived = await repository.archiveStudent(student.id, false);
    expect(archived.isActive).toBe(false);
    expect(await repository.countStudentRecords(student.id)).toBe(1);

    // Archiving ends the enrolment, so they leave the class roster too.
    const open = (await repository.listEnrollments(student.id)).filter(
      (row) => row.endedOn === null,
    );
    expect(open).toHaveLength(0);

    // Hidden by default, findable when asked for.
    const visible = await repository.listStudents({ search: archived.fullName });
    expect(visible.rows).toHaveLength(0);
    const including = await repository.listStudents({
      search: archived.fullName,
      includeInactive: true,
    });
    expect(including.rows).toHaveLength(1);

    const restored = await repository.archiveStudent(student.id, true);
    expect(restored.isActive).toBe(true);
  });
}, { timeout: TIMEOUT });

describe.skipIf(!enabled)('Reports', () => {
  let repository: SupabaseRepository;
  let year: SchoolYear;
  let cls: ClassWithContext;
  let session: ClassSession;
  let quarter: Quarter;
  const studentIds: string[] = [];

  beforeAll(async () => {
    const url = env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY!;

    const lookup = (await fetch(
      `${url}/rest/v1/profiles?phone=eq.${(env.SBS_TEST_PHONE ?? '').replace(/\D/g, '')}&select=email`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
    ).then((response) => response.json())) as Array<{ email: string }>;

    const grant = (await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lookup[0]!.email, password: env.SBS_TEST_PASSWORD }),
    }).then((response) => response.json())) as { access_token?: string };

    repository = new SupabaseRepository(
      createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${grant.access_token!}` } },
        realtime: { transport: (() => undefined) as never },
      }) as unknown as Client,
    );

    year = (await repository.getActiveSchoolYear())!;
    cls = (await repository.listClasses(year.id))[0]!;
    quarter = (await repository.getCurrentQuarter(year.id, TODAY))!;
    session = (await repository.listQuarterSessions(cls.class.id, quarter.id))[0]!;

    // Three students on known, distinct scores so ranking order is predictable rather than
    // whatever happens to be in the database.
    const marks = [
      { name: 'Report Top', participation: 20, classwork: 15 },
      { name: 'Report Middle', participation: 10, classwork: 8 },
      { name: 'Report Low', participation: 2, classwork: 1 },
    ];

    for (const mark of marks) {
      const student = await repository.createStudent(
        { fullName: `${mark.name} ${Date.now()}`, gender: 'male', categoryCode: cls.category.code },
        cls.class.id,
      );
      studentIds.push(student.id);

      await repository.saveRegisterEntry({
        classSessionId: session.id,
        studentId: student.id,
        attendance: 'present',
        participationScore: mark.participation,
        classworkScore: mark.classwork,
      });
    }
  });

  afterAll(async () => {
    // Deleted with the service role, not the repository: these students have register entries, and
    // the repository rightly refuses to erase those. Archiving would leave rows behind on the real
    // roster every time this runs.
    const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
      realtime: { transport: (() => undefined) as never },
    });

    if (studentIds.length > 0) {
      await admin.from('students').delete().in('id', studentIds);
    }
  });

  it('ranks students highest score first', async () => {
    const rankings = await repository.listScoreRankings({ classId: cls.class.id }, quarter.id);
    const mine = rankings.filter((row) => studentIds.includes(row.student.id));

    expect(mine).toHaveLength(3);
    // Descending by total, and rank follows position.
    for (const [index, row] of mine.entries()) {
      const next = mine[index + 1];
      if (next === undefined) continue;
      expect(row.totalScore).toBeGreaterThanOrEqual(next.totalScore);
      expect(row.rank).toBeLessThanOrEqual(next.rank);
    }

    // Attendance 15 + participation 20 + classwork 15 for the top student.
    expect(mine[0]!.totalScore).toBe(50);
    expect(mine[0]!.averageScore).toBe(50);
    expect(mine[0]!.sessionsRecorded).toBe(1);
  });

  it('scopes rankings to a class and a category', async () => {
    const byClass = await repository.listScoreRankings({ classId: cls.class.id }, quarter.id);
    const byCategory = await repository.listScoreRankings(
      { categoryId: cls.category.id },
      quarter.id,
    );

    // Every class in a category is a superset of one class within it.
    expect(byCategory.length).toBeGreaterThanOrEqual(byClass.length);
    for (const row of byClass) {
      expect(byCategory.map((entry) => entry.student.id)).toContain(row.student.id);
    }
  });

  it('summarises offering per class, and by quarter', async () => {
    await repository.saveSessionOffering(session.id, 9_400);

    const whole = await repository.listOfferingSummary(year.id);
    const mine = whole.find((row) => row.className === cls.class.name);

    expect(mine?.total).toBeGreaterThanOrEqual(9_400);
    expect(mine?.sundays).toBeGreaterThanOrEqual(1);
    // Sorted by total descending, so the biggest giver is first.
    for (const [index, row] of whole.entries()) {
      const next = whole[index + 1];
      if (next !== undefined) expect(row.total).toBeGreaterThanOrEqual(next.total);
    }

    // A quarter is a subset of the year, so it can never total more.
    const scoped = await repository.listOfferingSummary(year.id, quarter.id);
    const scopedTotal = scoped.reduce((sum, row) => sum + row.total, 0);
    const wholeTotal = whole.reduce((sum, row) => sum + row.total, 0);
    expect(scopedTotal).toBeLessThanOrEqual(wholeTotal);

    await repository.saveSessionOffering(session.id, null);
  });

  it('builds a register grid that lines up', async () => {
    const grid = await repository.getRegisterGrid(cls.class.id, quarter.id, TODAY);

    expect(grid.sessionTotals).toHaveLength(grid.sessions.length);
    for (const row of grid.rows) {
      expect(row.entries).toHaveLength(grid.sessions.length);
      // Recorded can never exceed the Sundays shown.
      expect(row.recorded).toBeLessThanOrEqual(grid.sessions.length);
    }

    const marked = grid.sessionTotals.find((total) => total.sessionId === session.id);
    expect(marked?.present).toBeGreaterThanOrEqual(3);
  });
}, { timeout: TIMEOUT });
