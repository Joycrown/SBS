import { describe, expect, it } from 'vitest';
import { isSunday } from '@/lib/domain/calendar';
import { MAX_CLASSWORK, MAX_PARTICIPATION } from '@/lib/domain/scoring';
import { buildDataset } from './fixtures';

const data = buildDataset();

describe('referential integrity', () => {
  const ids = {
    schoolYears: new Set(data.schoolYears.map((r) => r.id)),
    quarters: new Set(data.quarters.map((r) => r.id)),
    categories: new Set(data.categories.map((r) => r.id)),
    classes: new Set(data.classes.map((r) => r.id)),
    profiles: new Set(data.profiles.map((r) => r.id)),
    students: new Set(data.students.map((r) => r.id)),
    classSessions: new Set(data.classSessions.map((r) => r.id)),
    prepSessions: new Set(data.prepSessions.map((r) => r.id)),
  };

  it('resolves every class reference', () => {
    for (const cls of data.classes) {
      expect(ids.schoolYears.has(cls.schoolYearId)).toBe(true);
      expect(ids.categories.has(cls.categoryId)).toBe(true);
    }
  });

  it('resolves every enrollment reference', () => {
    for (const enrollment of data.enrollments) {
      expect(ids.students.has(enrollment.studentId)).toBe(true);
      expect(ids.classes.has(enrollment.classId)).toBe(true);
      expect(ids.schoolYears.has(enrollment.schoolYearId)).toBe(true);
    }
  });

  it('resolves every register entry reference', () => {
    for (const entry of data.registerEntries) {
      expect(ids.classSessions.has(entry.classSessionId)).toBe(true);
      expect(ids.students.has(entry.studentId)).toBe(true);
    }
  });

  it('resolves every class assignment reference', () => {
    for (const assignment of data.classAssignments) {
      expect(ids.classes.has(assignment.classId)).toBe(true);
      expect(ids.profiles.has(assignment.profileId)).toBe(true);
    }
  });

  it('resolves every prep and Sunday attendance reference', () => {
    for (const record of data.prepAttendance) {
      expect(ids.prepSessions.has(record.prepSessionId)).toBe(true);
      expect(ids.profiles.has(record.profileId)).toBe(true);
    }
    for (const record of data.sundayAttendance) {
      expect(ids.profiles.has(record.profileId)).toBe(true);
    }
  });

  it('resolves every visitor and quarter reference', () => {
    for (const visitor of data.visitors) {
      expect(ids.classes.has(visitor.classId)).toBe(true);
    }
    for (const record of data.visitorAttendance) {
      expect(ids.classSessions.has(record.classSessionId)).toBe(true);
      expect(data.visitors.some((v) => v.id === record.visitorId)).toBe(true);
    }
    for (const session of data.classSessions) {
      expect(ids.quarters.has(session.quarterId)).toBe(true);
    }
  });
});

describe('uniqueness', () => {
  it('has no duplicate register entry for a student in a session', () => {
    const keys = data.registerEntries.map((r) => `${r.classSessionId}:${r.studentId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('issues a unique student code to every student', () => {
    const codes = data.students.map((s) => s.studentCode);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('gives every profile a unique phone and email', () => {
    expect(new Set(data.profiles.map((p) => p.phone)).size).toBe(data.profiles.length);
    expect(new Set(data.profiles.map((p) => p.email)).size).toBe(data.profiles.length);
  });

  it('assigns each profile to at most one class per school year', () => {
    const keys = data.classAssignments.map((a) => `${a.profileId}:${a.schoolYearId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives each student at most one open enrollment per year', () => {
    const open = data.enrollments.filter((e) => e.endedOn === null);
    const keys = open.map((e) => `${e.studentId}:${e.schoolYearId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('has one session per class per date', () => {
    const keys = data.classSessions.map((s) => `${s.classId}:${s.sessionDate}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('domain rules', () => {
  it('activates exactly one school year', () => {
    expect(data.schoolYears.filter((y) => y.status === 'active')).toHaveLength(1);
  });

  it('defines four quarters with a valid lesson count', () => {
    expect(data.quarters).toHaveLength(4);
    for (const quarter of data.quarters) {
      expect([12, 13]).toContain(quarter.lessonCount);
    }
  });

  it('schedules every class session on a Sunday', () => {
    for (const session of data.classSessions) {
      expect(isSunday(session.sessionDate)).toBe(true);
    }
  });

  it('holds every score within its ceiling', () => {
    for (const entry of data.registerEntries) {
      expect(entry.participationScore).toBeGreaterThanOrEqual(0);
      expect(entry.participationScore).toBeLessThanOrEqual(MAX_PARTICIPATION);
      expect(entry.classworkScore).toBeGreaterThanOrEqual(0);
      expect(entry.classworkScore).toBeLessThanOrEqual(MAX_CLASSWORK);
    }
  });

  it('zeroes both scores on every absent entry', () => {
    for (const entry of data.registerEntries.filter((r) => r.attendance === 'absent')) {
      expect(entry.participationScore).toBe(0);
      expect(entry.classworkScore).toBe(0);
    }
  });

  it('never records a negative offering', () => {
    for (const session of data.classSessions) {
      if (session.offeringAmount !== null) {
        expect(session.offeringAmount).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('staffs every class with two teachers and one secretary', () => {
    for (const cls of data.classes) {
      const assignments = data.classAssignments.filter((a) => a.classId === cls.id);
      expect(assignments.filter((a) => a.position === 'teacher')).toHaveLength(2);
      expect(assignments.filter((a) => a.position === 'secretary')).toHaveLength(1);
    }
  });

  it('records day and month but no year for adults and youths', () => {
    const adultClassIds = new Set(
      data.classes
        .filter((c) => c.categoryId === 'category-adults' || c.categoryId === 'category-youths')
        .map((c) => c.id),
    );
    const adultStudentIds = new Set(
      data.enrollments.filter((e) => adultClassIds.has(e.classId)).map((e) => e.studentId),
    );

    for (const student of data.students.filter((s) => adultStudentIds.has(s.id))) {
      expect(student.dobYear).toBeNull();
      expect(student.dobDay).not.toBeNull();
      expect(student.dobMonth).not.toBeNull();
    }
  });

  it('records guardian details for children and teenagers', () => {
    const minorClassIds = new Set(
      data.classes
        .filter(
          (c) => c.categoryId === 'category-children' || c.categoryId === 'category-teenagers',
        )
        .map((c) => c.id),
    );
    const minorStudentIds = new Set(
      data.enrollments.filter((e) => minorClassIds.has(e.classId)).map((e) => e.studentId),
    );

    for (const student of data.students.filter((s) => minorStudentIds.has(s.id))) {
      expect(student.guardianName).not.toBeNull();
      expect(student.guardianPhone).not.toBeNull();
      expect(student.dobYear).not.toBeNull();
    }
  });
});

describe('required edge cases', () => {
  it('includes a student with neither phone nor email', () => {
    expect(data.students.some((s) => s.phone === null && s.email === null)).toBe(true);
  });

  it('includes a class filled to capacity', () => {
    const atCapacity = data.classes.some((cls) => {
      const enrolled = data.enrollments.filter(
        (e) => e.classId === cls.id && e.endedOn === null,
      ).length;
      return enrolled >= cls.capacity;
    });

    expect(atCapacity).toBe(true);
  });

  it('includes a worker who has exhausted the free Thursday allowance', () => {
    const year = data.schoolYears.find((y) => y.status === 'active');
    const nonCombined = new Set(
      data.prepSessions.filter((s) => s.mode !== 'combined').map((s) => s.id),
    );

    const usageByProfile = new Map<string, number>();
    for (const request of data.passRequests) {
      if (!request.consumedAllowance || !nonCombined.has(request.prepSessionId)) continue;
      usageByProfile.set(request.profileId, (usageByProfile.get(request.profileId) ?? 0) + 1);
    }

    const allowance = year?.freeThursdayAllowance ?? 0;
    expect([...usageByProfile.values()].some((used) => used >= allowance)).toBe(true);
  });

  it('includes a visitor who has attended three Sundays', () => {
    const attended = new Map<string, number>();
    for (const record of data.visitorAttendance) {
      if (record.attendance === 'absent') continue;
      attended.set(record.visitorId, (attended.get(record.visitorId) ?? 0) + 1);
    }

    expect([...attended.values()].some((count) => count >= 3)).toBe(true);
  });

  it('includes a visitor marked three times but present only twice', () => {
    const marked = new Map<string, { total: number; attended: number }>();
    for (const record of data.visitorAttendance) {
      const entry = marked.get(record.visitorId) ?? { total: 0, attended: 0 };
      entry.total += 1;
      if (record.attendance !== 'absent') entry.attended += 1;
      marked.set(record.visitorId, entry);
    }

    expect([...marked.values()].some((e) => e.total === 3 && e.attended === 2)).toBe(true);
  });

  it('zeroes scores on an absent visitor mark', () => {
    for (const record of data.visitorAttendance.filter((r) => r.attendance === 'absent')) {
      expect(record.participationScore).toBe(0);
      expect(record.classworkScore).toBe(0);
    }
  });

  it('includes a combined prep session that spends no allowance', () => {
    const combined = data.prepSessions.filter((s) => s.mode === 'combined');
    expect(combined.length).toBeGreaterThan(0);

    for (const session of combined) {
      const spent = data.passRequests.filter(
        (r) => r.prepSessionId === session.id && r.consumedAllowance,
      );
      expect(spent).toHaveLength(0);
    }
  });

  it('includes always-remote workers', () => {
    expect(data.profiles.some((p) => p.isAlwaysRemote)).toBe(true);
  });

  it('leaves some roster rows unrecorded in the latest week', () => {
    const latestByClass = new Map<string, number>();
    for (const session of data.classSessions) {
      const entries = data.registerEntries.filter((r) => r.classSessionId === session.id);
      if (entries.length === 0) continue;
      latestByClass.set(
        session.classId,
        Math.max(latestByClass.get(session.classId) ?? 0, session.weekOrdinal),
      );
    }

    const gaps = [...latestByClass.entries()].some(([classId, week]) => {
      const session = data.classSessions.find(
        (s) => s.classId === classId && s.weekOrdinal === week,
      );
      if (session === undefined) return false;

      const enrolled = data.enrollments.filter(
        (e) => e.classId === classId && e.endedOn === null,
      ).length;
      const recorded = data.registerEntries.filter((r) => r.classSessionId === session.id).length;

      return recorded < enrolled;
    });

    expect(gaps).toBe(true);
  });
});

describe('determinism', () => {
  it('produces identical data on every build', () => {
    expect(JSON.stringify(buildDataset())).toBe(JSON.stringify(buildDataset()));
  });

  it('generates a dataset of the expected shape', () => {
    expect(data.classes).toHaveLength(12);
    expect(data.students.length).toBeGreaterThan(140);
    expect(data.profiles).toHaveLength(37);
  });
});
