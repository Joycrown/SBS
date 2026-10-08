import { describe, expect, it } from 'vitest';
import {
  consecutiveAbsences,
  isSmsWeek,
  letterStage,
  workforceLetterMoment,
  type SundayRecord,
} from './absence';

function records(...attendance: Array<'present' | 'late' | 'absent' | null>): SundayRecord[] {
  // Most recent first, as the caller supplies them.
  return attendance.map((value, index) => ({
    sessionDate: `2026-09-${String(27 - index * 7).padStart(2, '0')}`,
    attendance: value,
  }));
}

describe('consecutiveAbsences', () => {
  it('counts a run back from the most recent Sunday', () => {
    expect(consecutiveAbsences(records('absent', 'absent', 'present'))).toBe(2);
  });

  it('is zero when the most recent Sunday was attended', () => {
    expect(consecutiveAbsences(records('present', 'absent', 'absent'))).toBe(0);
  });

  it('treats late as attending, because they came', () => {
    expect(consecutiveAbsences(records('late', 'absent'))).toBe(0);
  });

  it('steps over an unmarked Sunday without counting or breaking it', () => {
    // The register was never taken; that is the class's omission, not the student's absence.
    expect(consecutiveAbsences(records('absent', null, 'absent'))).toBe(2);
  });

  it('does not count an unmarked Sunday as a miss', () => {
    expect(consecutiveAbsences(records(null, null))).toBe(0);
  });

  it('handles a student with no history at all', () => {
    expect(consecutiveAbsences([])).toBe(0);
  });
});

describe('letterStage', () => {
  const FRESH = Number.POSITIVE_INFINITY;

  it('writes nothing for a single missed Sunday, which the SMS covers', () => {
    expect(letterStage(1, FRESH)).toBeNull();
  });

  it('writes nothing to someone who was there', () => {
    expect(letterStage(0, FRESH)).toBeNull();
  });

  it('matches the letter to the length of the absence', () => {
    expect(letterStage(2, FRESH)).toBe(2);
    expect(letterStage(3, FRESH)).toBe(3);
    expect(letterStage(4, FRESH)).toBe(4);
  });

  it('holds the fifth letter to monthly, so a long absence is not written to weekly', () => {
    expect(letterStage(5, 1)).toBeNull();
    expect(letterStage(9, 3)).toBeNull();
    expect(letterStage(5, 4)).toBe(5);
  });
});

describe('isSmsWeek', () => {
  it('is the first missed Sunday only', () => {
    expect(isSmsWeek(1)).toBe(true);
    expect(isSmsWeek(0)).toBe(false);
    expect(isSmsWeek(2)).toBe(false);
  });
});

describe('workforceLetterMoment', () => {
  const FRESH = Number.POSITIVE_INFINITY;

  it('writes after a first miss, but not to someone written to within the month', () => {
    expect(workforceLetterMoment(1, FRESH)).toBe('first');
    expect(workforceLetterMoment(1, 2)).toBeNull();
    expect(workforceLetterMoment(1, 4)).toBe('first');
  });

  it('gives the second week of a run room, and writes again on the third', () => {
    expect(workforceLetterMoment(2, FRESH)).toBeNull();
    expect(workforceLetterMoment(3, 2)).toBe('repeated');
  });

  it('holds a long absence to monthly letters', () => {
    expect(workforceLetterMoment(4, 1)).toBeNull();
    expect(workforceLetterMoment(6, 3)).toBeNull();
    expect(workforceLetterMoment(7, 4)).toBe('repeated');
  });

  it('writes nothing to someone who was there', () => {
    expect(workforceLetterMoment(0, FRESH)).toBeNull();
  });
});
