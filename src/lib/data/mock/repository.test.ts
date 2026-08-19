import { beforeEach, describe, expect, it } from 'vitest';
import { MockRepository } from './repository';

function repo(): MockRepository {
  return new MockRepository({ latencyMs: 0 });
}

describe('session and structure', () => {
  it('resolves the acting profile with its roles', async () => {
    const session = await repo().getSessionUser();

    expect(session?.roles).toContain('super_admin');
    expect(session?.profile.fullName).toBeTruthy();
  });

  it('exposes exactly one active school year', async () => {
    const year = await repo().getActiveSchoolYear();
    expect(year?.status).toBe('active');
  });

  it('returns quarters in ordinal order', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');

    expect(quarters.map((q) => q.ordinal)).toEqual([1, 2, 3, 4]);
  });

  it('returns categories in display order', async () => {
    const categories = await repo().listCategories();
    expect(categories.map((c) => c.code)).toEqual(['adults', 'youths', 'teenagers', 'children']);
  });
});

describe('register', () => {
  let client: MockRepository;
  let sessionId: string;

  beforeEach(async () => {
    client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-adults-a', quarters[0]?.id ?? '');
    sessionId = sessions[0]?.id ?? '';
  });

  it('returns a roster sorted by name with entries attached', async () => {
    const roster = await client.getRoster(sessionId);

    expect(roster.length).toBeGreaterThan(0);
    const names = roster.map((r) => r.student.fullName);
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
  });

  it('zeroes both scores when a student is marked absent', async () => {
    const roster = await client.getRoster(sessionId);
    const studentId = roster[0]?.student.id ?? '';

    const saved = await client.saveRegisterEntry({
      classSessionId: sessionId,
      studentId,
      attendance: 'absent',
      participationScore: 20,
      classworkScore: 15,
    });

    expect(saved.participationScore).toBe(0);
    expect(saved.classworkScore).toBe(0);
  });

  it('clamps scores to their ceilings', async () => {
    const roster = await client.getRoster(sessionId);
    const studentId = roster[0]?.student.id ?? '';

    const saved = await client.saveRegisterEntry({
      classSessionId: sessionId,
      studentId,
      attendance: 'present',
      participationScore: 99,
      classworkScore: 99,
    });

    expect(saved.participationScore).toBe(20);
    expect(saved.classworkScore).toBe(15);
  });

  it('updates rather than duplicating an existing entry', async () => {
    const roster = await client.getRoster(sessionId);
    const studentId = roster[0]?.student.id ?? '';

    await client.saveRegisterEntry({
      classSessionId: sessionId,
      studentId,
      attendance: 'present',
      participationScore: 10,
      classworkScore: 10,
    });
    await client.saveRegisterEntry({
      classSessionId: sessionId,
      studentId,
      attendance: 'late',
      participationScore: 12,
      classworkScore: 8,
    });

    const after = await client.getRoster(sessionId);
    const matches = after.filter((r) => r.student.id === studentId);

    expect(matches).toHaveLength(1);
    expect(matches[0]?.entry?.attendance).toBe('late');
    expect(matches[0]?.entry?.participationScore).toBe(12);
  });

  it('rejects a negative offering and accepts a valid one', async () => {
    await expect(client.saveSessionOffering(sessionId, -1)).rejects.toThrow(/negative/i);

    const saved = await client.saveSessionOffering(sessionId, 4200.5);
    expect(saved.offeringAmount).toBe(4200.5);
  });

  it('counts unrecorded students in the class summary', async () => {
    const roster = await client.getRoster(sessionId);
    const summary = await client.getClassSummary(sessionId);
    const recorded = roster.filter((r) => r.entry !== null).length;

    expect(summary.unrecorded).toBe(roster.length - recorded);
    expect(summary.present + summary.late + summary.absent).toBe(recorded);
  });
});

describe('visitors', () => {
  it('records a visitor as present on the Sunday they were captured', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-youths-a', quarters[0]?.id ?? '');
    const sessionId = sessions[0]?.id ?? '';

    const visitor = await client.addVisitor({
      classId: 'class-youths-a',
      classSessionId: sessionId,
      fullName: 'Bisi Okonkwo',
      phone: '08111222333',
    });

    const roster = await client.listSessionVisitors(sessionId);
    const row = roster.find((r) => r.visitor.id === visitor.id);

    expect(row?.attendance?.attendance).toBe('present');
    expect(row?.attendedCount).toBe(1);
    expect(row?.isConvertible).toBe(false);
  });

  it('accepts a visitor with only a name', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-youths-b', quarters[0]?.id ?? '');

    const visitor = await client.addVisitor({
      classId: 'class-youths-b',
      classSessionId: sessions[0]?.id ?? '',
      fullName: 'Anonymous Guest',
    });

    expect(visitor.phone).toBeNull();
  });

  it('carries a visitor onto later sessions so they can be marked again', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-teenagers-a', quarters[0]?.id ?? '');

    const visitor = await client.addVisitor({
      classId: 'class-teenagers-a',
      classSessionId: sessions[0]?.id ?? '',
      fullName: 'Returning Guest',
    });

    const later = await client.listSessionVisitors(sessions[2]?.id ?? '');
    const row = later.find((r) => r.visitor.id === visitor.id);

    expect(row).toBeDefined();
    expect(row?.attendance).toBeNull();
  });

  it('does not list a visitor on sessions before they first appeared', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-children-a', quarters[0]?.id ?? '');

    const visitor = await client.addVisitor({
      classId: 'class-children-a',
      classSessionId: sessions[3]?.id ?? '',
      fullName: 'Late Arrival',
    });

    const earlier = await client.listSessionVisitors(sessions[1]?.id ?? '');
    expect(earlier.map((r) => r.visitor.id)).not.toContain(visitor.id);
  });

  it('scores a visitor like a student and zeroes an absence', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-adults-a', quarters[0]?.id ?? '');
    const roster = await client.listSessionVisitors(sessions[0]?.id ?? '');
    const visitorId = roster[0]?.visitor.id ?? '';

    const scored = await client.saveVisitorAttendance({
      visitorId,
      classSessionId: sessions[0]?.id ?? '',
      attendance: 'present',
      participationScore: 99,
      classworkScore: 99,
    });
    expect(scored.participationScore).toBe(20);
    expect(scored.classworkScore).toBe(15);

    const absent = await client.saveVisitorAttendance({
      visitorId,
      classSessionId: sessions[0]?.id ?? '',
      attendance: 'absent',
      participationScore: 20,
      classworkScore: 15,
    });
    expect(absent.participationScore).toBe(0);
    expect(absent.classworkScore).toBe(0);
  });

  it('converts a visitor into an enrolled student and keeps the link', async () => {
    const client = repo();
    const records = await client.listClassVisitors('class-adults-a');
    const convertible = records.find((record) => record.isConvertible);
    if (convertible === undefined) throw new Error('fixture produced no convertible visitor');

    const student = await client.convertVisitorToStudent(convertible.visitor.id, 'class-adults-a');

    expect(student.studentCode).toMatch(/^SBS-2026-ADT-\d{4}$/);
    expect(student.convertedFromVisitorId).toBe(convertible.visitor.id);

    const enrollments = await client.listEnrollments(student.id);
    expect(enrollments[0]?.classId).toBe('class-adults-a');
  });

  it('drops a converted visitor from the visitor roster', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-adults-a', quarters[0]?.id ?? '');
    const records = await client.listClassVisitors('class-adults-a');
    const convertible = records.find((record) => record.isConvertible);
    if (convertible === undefined) throw new Error('fixture produced no convertible visitor');

    await client.convertVisitorToStudent(convertible.visitor.id, 'class-adults-a');

    const roster = await client.listSessionVisitors(sessions[2]?.id ?? '');
    expect(roster.map((r) => r.visitor.id)).not.toContain(convertible.visitor.id);
  });
});

describe('students', () => {
  it('finds a student by partial name and by exact code', async () => {
    const client = repo();
    const all = await client.listStudents({});
    const target = all.rows[0];
    if (target === undefined) throw new Error('fixture produced no students');

    const partial = target.fullName.slice(0, 4);
    const byName = await client.listStudents({ search: partial });
    expect(byName.rows.length).toBeGreaterThan(0);

    const byCode = await client.listStudents({ search: target.studentCode });
    expect(byCode.rows.map((s) => s.id)).toContain(target.id);
  });

  it('paginates without losing the total', async () => {
    const client = repo();
    const page = await client.listStudents({ limit: 10, offset: 0 });
    const all = await client.listStudents({});

    expect(page.rows).toHaveLength(10);
    expect(page.total).toBe(all.total);
  });

  it('filters to a single class', async () => {
    const client = repo();
    const result = await client.listStudents({ classId: 'class-children-a' });

    expect(result.rows.length).toBeGreaterThan(0);
    expect(result.total).toBe(result.rows.length);
  });

  it('preserves history when an enrollment ends', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: 'class-teenagers-a', limit: 1 });
    const studentId = roster.rows[0]?.id ?? '';

    const before = await client.getStudentTotals(studentId);
    const enrollments = await client.listEnrollments(studentId);
    await client.endEnrollment(enrollments[0]?.id ?? '', 'moved_category');

    const after = await client.getStudentTotals(studentId);
    expect(after.totalScore).toBe(before.totalScore);

    const remaining = await client.listStudents({ classId: 'class-teenagers-a' });
    expect(remaining.rows.map((s) => s.id)).not.toContain(studentId);
  });

  it('refuses a second open enrollment in the same year', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: 'class-adults-b', limit: 1 });
    const studentId = roster.rows[0]?.id ?? '';

    await expect(client.enrollStudent(studentId, 'class-adults-c')).rejects.toThrow(
      /already has an open enrollment/i,
    );
  });

  it('issues sequential codes within a category', async () => {
    const client = repo();
    const first = await client.createStudent(
      { fullName: 'New Adult One', gender: 'male', categoryCode: 'adults' },
      'class-adults-b',
    );
    const second = await client.createStudent(
      { fullName: 'New Adult Two', gender: 'female', categoryCode: 'adults' },
      'class-adults-b',
    );

    const firstSeq = Number(first.studentCode.split('-').at(-1));
    const secondSeq = Number(second.studentCode.split('-').at(-1));

    expect(secondSeq).toBe(firstSeq + 1);
  });
});

describe('workforce and prep', () => {
  it('reports always-remote workers as exempt from the allowance', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const workforce = await client.listWorkforce(year?.id ?? '');
    const remote = workforce.find((w) => w.profile.isAlwaysRemote);
    if (remote === undefined) throw new Error('fixture produced no always-remote worker');

    const standing = await client.getPrepStanding(remote.profile.id, year?.id ?? '');

    expect(standing.isExempt).toBe(true);
    expect(standing.remaining).toBe(0);
    expect(standing.allowance).toBe(0);
  });

  it('refuses a pass request from an always-remote worker', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const workforce = await client.listWorkforce(year?.id ?? '');
    const remote = workforce.find((w) => w.profile.isAlwaysRemote);
    const sessions = await client.listPrepSessions(year?.id ?? '');

    await expect(
      client.requestFreeThursday(sessions[0]?.id ?? '', remote?.profile.id ?? ''),
    ).rejects.toThrow(/always-remote/i);
  });

  it('refuses a pass request once the allowance is spent', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const workforce = await client.listWorkforce(year?.id ?? '');
    const sessions = await client.listPrepSessions(year?.id ?? '');

    const standings = await Promise.all(
      workforce.map(async (w) => ({
        id: w.profile.id,
        standing: await client.getPrepStanding(w.profile.id, year?.id ?? ''),
      })),
    );
    const exhausted = standings.find((s) => !s.standing.isExempt && s.standing.remaining === 0);
    if (exhausted === undefined) throw new Error('fixture produced no exhausted worker');

    await expect(client.requestFreeThursday(sessions[5]?.id ?? '', exhausted.id)).rejects.toThrow(
      /no free thursdays/i,
    );
  });

  it('spends no allowance on a combined session', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const sessions = await client.listPrepSessions(year?.id ?? '');
    const combined = sessions.find((s) => s.mode === 'combined');
    if (combined === undefined) throw new Error('fixture produced no combined session');

    const requests = await client.listPassRequests(combined.id);
    expect(requests.filter((r) => r.consumedAllowance)).toHaveLength(0);
  });

  it('caps Super Admin grants at the weekly allowance', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const sessions = await client.listPrepSessions(year?.id ?? '');
    const workforce = await client.listWorkforce(year?.id ?? '');
    const target = sessions[4]?.id ?? '';
    const admin = 'profile-0001';

    const eligible = workforce.filter((w) => !w.profile.isAlwaysRemote).slice(0, 3);

    await client.grantExtraPass(target, eligible[0]?.profile.id ?? '', admin);
    await client.grantExtraPass(target, eligible[1]?.profile.id ?? '', admin);

    await expect(
      client.grantExtraPass(target, eligible[2]?.profile.id ?? '', admin),
    ).rejects.toThrow(/allowance of 2 is exhausted/i);
  });

  it('records a grant as an extra pass rather than a refund', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const sessions = await client.listPrepSessions(year?.id ?? '');
    const workforce = await client.listWorkforce(year?.id ?? '');
    const worker = workforce.find((w) => !w.profile.isAlwaysRemote);

    const before = await client.getPrepStanding(worker?.profile.id ?? '', year?.id ?? '');
    const granted = await client.grantExtraPass(
      sessions[2]?.id ?? '',
      worker?.profile.id ?? '',
      'profile-0001',
    );
    const after = await client.getPrepStanding(worker?.profile.id ?? '', year?.id ?? '');

    expect(granted.consumedAllowance).toBe(false);
    expect(granted.grantedBy).toBe('profile-0001');
    expect(after.used).toBe(before.used);
  });

  it('refuses to override self check-in attendance manually', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const sessions = await client.listPrepSessions(year?.id ?? '');
    const attendance = await client.listPrepAttendance(sessions[0]?.id ?? '');
    const selfCheckin = attendance.find((a) => a.source === 'self_checkin');
    if (selfCheckin === undefined) throw new Error('fixture produced no self check-in record');

    await expect(
      client.markPrepAttendance(sessions[0]?.id ?? '', selfCheckin.profileId, 'absent'),
    ).rejects.toThrow(/cannot be overridden/i);
  });

  it('keeps Thursday and Sunday attendance separate', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const quarters = await client.listQuarters(year?.id ?? '');
    const sessions = await client.listQuarterSessions('class-adults-a', quarters[0]?.id ?? '');
    const sunday = sessions[0]?.sessionDate ?? '';

    const records = await client.listSundayAttendance(year?.id ?? '', sunday);
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.sessionDate).toBe(sunday);
    }
  });

  it('refuses a second class assignment in the same year', async () => {
    const client = repo();
    const year = await client.getActiveSchoolYear();
    const workforce = await client.listWorkforce(year?.id ?? '');
    const assigned = workforce.find((w) => w.assignment !== null);

    await expect(
      client.assignToClass(assigned?.profile.id ?? '', 'class-children-b', 'teacher'),
    ).rejects.toThrow(/already assigned/i);
  });
});

describe('error injection', () => {
  it('rejects every call when configured to fail', async () => {
    const failing = new MockRepository({ latencyMs: 0, failAll: true });
    await expect(failing.getActiveSchoolYear()).rejects.toThrow(/configured to fail/i);
  });
});
