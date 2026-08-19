import { describe, expect, it } from 'vitest';
import { MockRepository } from './repository';

function repo(): MockRepository {
  return new MockRepository({ latencyMs: 0 });
}

const CLASS_ID = 'class-adults-a';

describe('listClassVisitors', () => {
  it('groups repeat visits into one record with a visit count', async () => {
    const records = await repo().listClassVisitors(CLASS_ID);
    const repeat = records.find((record) => record.visitCount >= 3);

    expect(repeat).toBeDefined();
    expect(repeat?.visitor.fullName).toBe('Titilayo Aluko');
  });

  it('marks a third-visit visitor as convertible', async () => {
    const records = await repo().listClassVisitors(CLASS_ID);
    const convertible = records.filter((record) => record.isConvertible);

    expect(convertible.length).toBeGreaterThan(0);
    for (const record of convertible) {
      expect(record.visitCount).toBeGreaterThanOrEqual(3);
      expect(record.visitor.convertedStudentId).toBeNull();
    }
  });

  it('does not mark a first or second visit as convertible', async () => {
    const records = await repo().listClassVisitors(CLASS_ID);

    for (const record of records.filter((r) => r.visitCount < 3)) {
      expect(record.isConvertible).toBe(false);
    }
  });

  it('stops offering conversion once the visitor is enrolled', async () => {
    const client = repo();
    const before = await client.listClassVisitors(CLASS_ID);
    const target = before.find((record) => record.isConvertible);
    if (target === undefined) throw new Error('fixture produced no convertible visitor');

    await client.convertVisitorToStudent(target.visitor.id, CLASS_ID);

    const after = await client.listClassVisitors(CLASS_ID);
    const same = after.find((record) => record.visitor.fullName === target.visitor.fullName);

    expect(same?.isConvertible).toBe(false);
  });

  it('excludes visitors from other classes', async () => {
    const records = await repo().listClassVisitors(CLASS_ID);
    const sessions = new Set(
      (
        await repo().listQuarterSessions(
          CLASS_ID,
          (await repo().listQuarters('year-2026'))[0]?.id ?? '',
        )
      ).map((session) => session.id),
    );

    for (const record of records) {
      expect(sessions.has(record.visitor.classSessionId)).toBe(true);
    }
  });
});

describe('removeFromClass', () => {
  it('ends the enrollment with the given reason', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: CLASS_ID, limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    const enrollment = await client.removeFromClass(student.id, CLASS_ID, 'moved_category');

    expect(enrollment.endedOn).not.toBeNull();
    expect(enrollment.endReason).toBe('moved_category');
  });

  it('removes the student from future rosters but keeps their scores', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: CLASS_ID, limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    const before = await client.getStudentTotals(student.id);
    await client.removeFromClass(student.id, CLASS_ID, 'left_school');

    const after = await client.getStudentTotals(student.id);
    const remaining = await client.listStudents({ classId: CLASS_ID });

    expect(after.totalScore).toBe(before.totalScore);
    expect(after.sessionsRecorded).toBe(before.sessionsRecorded);
    expect(remaining.rows.map((s) => s.id)).not.toContain(student.id);
  });

  it('refuses to remove a student who is not enrolled in that class', async () => {
    const client = repo();
    const other = await client.listStudents({ classId: 'class-youths-a', limit: 1 });
    const student = other.rows[0];
    if (student === undefined) throw new Error('fixture produced no youths roster');

    await expect(client.removeFromClass(student.id, CLASS_ID, 'removed')).rejects.toThrow(
      /no open enrollment/i,
    );
  });

  it('allows re-enrolment after removal', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: CLASS_ID, limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    await client.removeFromClass(student.id, CLASS_ID, 'removed');
    const enrollment = await client.enrollStudent(student.id, CLASS_ID);

    expect(enrollment.endedOn).toBeNull();
  });
});

describe('listRosterChanges', () => {
  it('records an addition for every enrollment', async () => {
    const changes = await repo().listRosterChanges(CLASS_ID);

    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((change) => change.action === 'added')).toBe(true);
  });

  it('adds a removal entry carrying the reason', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: CLASS_ID, limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    await client.removeFromClass(student.id, CLASS_ID, 'moved_category');
    const changes = await client.listRosterChanges(CLASS_ID);
    const removal = changes.find((change) => change.action === 'removed');

    expect(removal?.student.id).toBe(student.id);
    expect(removal?.reason).toBe('moved_category');
  });

  it('orders changes with the most recent first', async () => {
    const changes = await repo().listRosterChanges(CLASS_ID);
    const dates = changes.map((change) => change.occurredOn);

    expect([...dates].sort().reverse()).toEqual(dates);
  });
});

describe('getQuarterClassSummary', () => {
  it('summarises recorded Sundays, scores and offering', async () => {
    const client = repo();
    const quarter = (await client.listQuarters('year-2026'))[0];
    if (quarter === undefined) throw new Error('fixture produced no quarter');

    const summary = await client.getQuarterClassSummary(CLASS_ID, quarter.id, '2026-09-13');

    expect(summary.sessionsTotal).toBe(14);
    expect(summary.sessionsRecorded).toBeGreaterThan(0);
    expect(summary.sessionsRecorded).toBeLessThanOrEqual(summary.sessionsTotal);
    expect(summary.averageScore).toBeGreaterThan(0);
    expect(summary.averageScore).toBeLessThanOrEqual(50);
    expect(summary.offeringTotal).toBeGreaterThan(0);
  });

  it('reports an attendance rate between zero and one', async () => {
    const client = repo();
    const quarter = (await client.listQuarters('year-2026'))[0];
    const summary = await client.getQuarterClassSummary(CLASS_ID, quarter?.id ?? '', '2026-09-13');

    expect(summary.averageAttendanceRate).toBeGreaterThan(0);
    expect(summary.averageAttendanceRate).toBeLessThanOrEqual(1);
  });

  it('selects the session for the given date', async () => {
    const client = repo();
    const quarter = (await client.listQuarters('year-2026'))[0];
    const summary = await client.getQuarterClassSummary(CLASS_ID, quarter?.id ?? '', '2026-09-06');

    expect(summary.currentSession?.sessionDate).toBe('2026-09-06');
  });

  it('falls back to the most recent past session when the date is not a Sunday', async () => {
    const client = repo();
    const quarter = (await client.listQuarters('year-2026'))[0];
    const summary = await client.getQuarterClassSummary(CLASS_ID, quarter?.id ?? '', '2026-09-09');

    expect(summary.currentSession?.sessionDate).toBe('2026-09-06');
  });

  it('reports the first session before the quarter begins', async () => {
    const client = repo();
    const quarter = (await client.listQuarters('year-2026'))[0];
    const summary = await client.getQuarterClassSummary(CLASS_ID, quarter?.id ?? '', '2026-07-01');

    expect(summary.currentSession?.weekOrdinal).toBe(1);
  });
});
