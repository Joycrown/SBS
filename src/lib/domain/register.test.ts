import { describe, expect, it } from 'vitest';
import {
  applyAttendance,
  applyClasswork,
  applyParticipation,
  formatNaira,
  markAllPresent,
  parseOffering,
  rowScore,
  scoresLocked,
  totals,
  type RegisterRowState,
} from './register';

function row(overrides: Partial<RegisterRowState> = {}): RegisterRowState {
  return {
    studentId: 'student-1',
    attendance: null,
    participation: null,
    classwork: null,
    save: 'clean',
    ...overrides,
  };
}

describe('rowScore', () => {
  it('scores nothing for an unrecorded row', () => {
    expect(rowScore(row())).toBe(0);
  });

  it('adds attendance, participation and classwork', () => {
    expect(rowScore(row({ attendance: 'present', participation: 20, classwork: 15 }))).toBe(50);
    expect(rowScore(row({ attendance: 'late', participation: 10, classwork: 5 }))).toBe(20);
  });

  it('treats blank scores as zero', () => {
    expect(rowScore(row({ attendance: 'present' }))).toBe(15);
  });

  it('scores an absent row at zero', () => {
    expect(rowScore(row({ attendance: 'absent', participation: 20, classwork: 15 }))).toBe(0);
  });
});

describe('applyAttendance', () => {
  it('zeroes both scores when marking absent', () => {
    const result = applyAttendance(row({ participation: 18, classwork: 12 }), 'absent');

    expect(result.participation).toBe(0);
    expect(result.classwork).toBe(0);
  });

  it('does not resurrect earlier scores when attendance is restored', () => {
    const absent = applyAttendance(row({ participation: 18, classwork: 12 }), 'absent');
    const restored = applyAttendance(absent, 'present');

    expect(restored.participation).toBe(0);
    expect(restored.classwork).toBe(0);
  });

  it('leaves scores untouched when switching between present and late', () => {
    const present = row({ attendance: 'present', participation: 14, classwork: 9 });
    const late = applyAttendance(present, 'late');

    expect(late.participation).toBe(14);
    expect(late.classwork).toBe(9);
  });
});

describe('score entry', () => {
  it('clamps each score to its ceiling', () => {
    expect(applyParticipation(row({ attendance: 'present' }), 99).participation).toBe(20);
    expect(applyClasswork(row({ attendance: 'present' }), 99).classwork).toBe(15);
  });

  it('treats negatives as zero and keeps a cleared field blank', () => {
    expect(applyParticipation(row({ attendance: 'present' }), -4).participation).toBe(0);
    expect(applyParticipation(row({ attendance: 'present' }), null).participation).toBeNull();
  });

  it('refuses score entry while the row is absent', () => {
    const absent = row({ attendance: 'absent', participation: 0, classwork: 0 });

    expect(applyParticipation(absent, 15).participation).toBe(0);
    expect(applyClasswork(absent, 10).classwork).toBe(0);
    expect(scoresLocked(absent)).toBe(true);
  });
});

describe('markAllPresent', () => {
  it('records every unmarked student as present', () => {
    const result = markAllPresent([row({ studentId: 'a' }), row({ studentId: 'b' })]);

    expect(result.every((r) => r.attendance === 'present')).toBe(true);
  });

  it('leaves existing entries and their scores alone', () => {
    const result = markAllPresent([
      row({ studentId: 'a', attendance: 'late', participation: 12, classwork: 8 }),
      row({ studentId: 'b', attendance: 'absent', participation: 0, classwork: 0 }),
      row({ studentId: 'c' }),
    ]);

    expect(result[0]?.attendance).toBe('late');
    expect(result[0]?.participation).toBe(12);
    expect(result[1]?.attendance).toBe('absent');
    expect(result[2]?.attendance).toBe('present');
  });
});

describe('totals', () => {
  it('counts each attendance state and the unrecorded remainder', () => {
    const result = totals([
      row({ attendance: 'present', participation: 20, classwork: 15 }),
      row({ attendance: 'late', participation: 10, classwork: 5 }),
      row({ attendance: 'absent' }),
      row(),
    ]);

    expect(result).toMatchObject({
      present: 1,
      late: 1,
      absent: 1,
      unrecorded: 1,
      recordedCount: 3,
    });
  });

  it('averages over recorded rows only', () => {
    const result = totals([
      row({ attendance: 'present', participation: 20, classwork: 15 }),
      row({ attendance: 'absent' }),
      row(),
    ]);

    expect(result.averageScore).toBe(25);
  });

  it('reports zeroes for an empty roster', () => {
    expect(totals([])).toEqual({
      present: 0,
      late: 0,
      absent: 0,
      unrecorded: 0,
      recordedCount: 0,
      averageScore: 0,
    });
  });
});

describe('parseOffering', () => {
  it('accepts a decimal amount', () => {
    expect(parseOffering('4200.50')).toEqual({ amount: 4200.5, error: null });
  });

  it('accepts thousands separators', () => {
    expect(parseOffering('12,500')).toEqual({ amount: 12500, error: null });
  });

  it('treats a blank field as no amount', () => {
    expect(parseOffering('')).toEqual({ amount: null, error: null });
    expect(parseOffering('   ')).toEqual({ amount: null, error: null });
  });

  it('rejects a negative amount', () => {
    expect(parseOffering('-100').error).toBe('Offering cannot be negative');
  });

  it('rejects non-numeric input', () => {
    expect(parseOffering('abc').error).toBe('Enter a valid amount');
  });

  it('rounds to kobo', () => {
    expect(parseOffering('100.456').amount).toBe(100.46);
  });
});

describe('formatNaira', () => {
  it('formats an amount with the naira sign and two decimals', () => {
    expect(formatNaira(4200.5)).toBe('₦4,200.50');
    expect(formatNaira(0)).toBe('₦0.00');
  });

  it('shows a dash when nothing is recorded', () => {
    expect(formatNaira(null)).toBe('—');
  });
});
