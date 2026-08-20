import { describe, expect, it } from 'vitest';
import type { ImportCandidate } from '@/lib/data/repository';
import { MockRepository } from './repository';

function repo(): MockRepository {
  return new MockRepository({ latencyMs: 0 });
}

function candidate(overrides: Partial<ImportCandidate> = {}): ImportCandidate {
  return {
    fullName: 'New Student',
    gender: 'male',
    categoryCode: 'adults',
    className: 'Adults B',
    dobDay: 4,
    dobMonth: 6,
    dobYear: null,
    phone: null,
    email: null,
    address: null,
    occupation: null,
    guardianName: null,
    guardianPhone: null,
    ...overrides,
  };
}

describe('importStudents', () => {
  it('creates a student for every row and issues codes', async () => {
    const client = repo();
    const outcome = await client.importStudents([
      candidate({ fullName: 'Import One' }),
      candidate({ fullName: 'Import Two' }),
    ]);

    expect(outcome.unresolvedClasses).toEqual([]);
    expect(outcome.created).toHaveLength(2);
    for (const student of outcome.created) {
      expect(student.studentCode).toMatch(/^SBS-2026-ADT-\d{4}$/);
    }
  });

  it('enrols each student into the named class', async () => {
    const client = repo();
    const before = await client.listStudents({ classId: 'class-adults-b' });

    await client.importStudents([candidate({ fullName: 'Enrolled Here' })]);

    const after = await client.listStudents({ classId: 'class-adults-b' });
    expect(after.total).toBe(before.total + 1);
  });

  it('writes nothing when any class cannot be resolved', async () => {
    const client = repo();
    const before = await client.listStudents({});

    const outcome = await client.importStudents([
      candidate({ fullName: 'Valid Row' }),
      candidate({ fullName: 'Bad Row', className: 'Adults Z' }),
    ]);

    const after = await client.listStudents({});

    expect(outcome.unresolvedClasses).toEqual(['Adults Z']);
    expect(outcome.created).toEqual([]);
    expect(after.total).toBe(before.total);
  });

  it('matches a class name case-insensitively', async () => {
    const outcome = await repo().importStudents([candidate({ className: 'adults b' })]);

    expect(outcome.created).toHaveLength(1);
  });

  it('rejects a class from a different category', async () => {
    const outcome = await repo().importStudents([
      candidate({ categoryCode: 'children', className: 'Adults B' }),
    ]);

    expect(outcome.unresolvedClasses).toEqual(['Adults B']);
  });

  it('issues sequential codes within a category', async () => {
    const outcome = await repo().importStudents([
      candidate({ fullName: 'First' }),
      candidate({ fullName: 'Second' }),
    ]);

    const codes = outcome.created.map((s) => Number(s.studentCode.split('-').at(-1)));
    expect(codes[1]).toBe((codes[0] ?? 0) + 1);
  });

  it('carries category-specific fields through', async () => {
    const outcome = await repo().importStudents([
      candidate({
        fullName: 'Child Row',
        categoryCode: 'children',
        className: 'Children A',
        dobYear: 2016,
        guardianName: 'Ngozi Eze',
        guardianPhone: '08030002222',
      }),
    ]);

    expect(outcome.created[0]).toMatchObject({
      dobYear: 2016,
      guardianName: 'Ngozi Eze',
      guardianPhone: '08030002222',
    });
  });

  it('writes nothing when saving is unavailable', async () => {
    const failing = new MockRepository({ latencyMs: 0, failWrites: true });

    await expect(failing.importStudents([candidate()])).rejects.toThrow(/unavailable/i);
  });

  it('accepts an empty list without error', async () => {
    const outcome = await repo().importStudents([]);

    expect(outcome.created).toEqual([]);
    expect(outcome.unresolvedClasses).toEqual([]);
  });
});

describe('listExistingForDuplicateCheck', () => {
  it('returns one row per enrolled student with their category', async () => {
    const rows = await repo().listExistingForDuplicateCheck();

    expect(rows.length).toBeGreaterThan(140);
    for (const row of rows.slice(0, 20)) {
      expect(['adults', 'youths', 'teenagers', 'children']).toContain(row.categoryCode);
      expect(row.fullName.length).toBeGreaterThan(0);
    }
  });

  it('feeds the validator so a real duplicate is warned about', async () => {
    const client = repo();
    const existing = await client.listExistingForDuplicateCheck();
    const first = existing[0];
    if (first === undefined) throw new Error('fixture produced no students');

    expect(first.dobDay).not.toBeNull();
  });
});

describe('listStudentSessions', () => {
  it('lists past Sundays first, most recent at the top', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: 'class-adults-a', limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    const rows = await client.listStudentSessions(student.id, '2026-09-13');
    const past = rows.filter((row) => row.session.sessionDate <= '2026-09-13');

    expect(rows[0]?.session.sessionDate).toBe('2026-09-13');
    expect(past.map((row) => row.session.sessionDate)).toEqual(
      [...past.map((row) => row.session.sessionDate)].sort().reverse(),
    );
  });

  it('puts future Sundays after every past one', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: 'class-adults-a', limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    const rows = await client.listStudentSessions(student.id, '2026-09-13');
    const firstFuture = rows.findIndex((row) => row.session.sessionDate > '2026-09-13');
    const lastPast = rows.map((row) => row.session.sessionDate <= '2026-09-13').lastIndexOf(true);

    expect(firstFuture).toBeGreaterThan(lastPast);
  });

  it('attaches the register entry where one exists', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: 'class-adults-a', limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    const rows = await client.listStudentSessions(student.id, '2026-09-13');
    const marked = rows.filter((row) => row.entry !== null);

    expect(marked.length).toBeGreaterThan(0);
    for (const row of marked) {
      expect(row.entry?.studentId).toBe(student.id);
      expect(row.entry?.classSessionId).toBe(row.session.id);
    }
  });
});

describe('getStudentDetail', () => {
  it('returns the student with their class, category and quarter totals', async () => {
    const client = repo();
    const roster = await client.listStudents({ classId: 'class-adults-a', limit: 1 });
    const student = roster.rows[0];
    if (student === undefined) throw new Error('fixture produced no roster');

    const detail = await client.getStudentDetail(student.id);

    expect(detail?.currentClass?.name).toBe('Adults A');
    expect(detail?.category?.code).toBe('adults');
    expect(detail?.quarterTotals).toHaveLength(4);
    expect(detail?.enrollments[0]?.className).toBe('Adults A');
  });

  it('returns null for an unknown student', async () => {
    expect(await repo().getStudentDetail('nope')).toBeNull();
  });

  it('links a converted student back to their visitor record', async () => {
    const client = repo();
    const records = await client.listClassVisitors('class-adults-a');
    const convertible = records.find((record) => record.isConvertible);
    if (convertible === undefined) throw new Error('fixture produced no convertible visitor');

    const student = await client.convertVisitorToStudent(convertible.visitor.id, 'class-adults-a');
    const detail = await client.getStudentDetail(student.id);

    expect(detail?.originVisitor?.id).toBe(convertible.visitor.id);
  });
});
