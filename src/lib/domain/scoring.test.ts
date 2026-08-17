import { describe, expect, it } from 'vitest';
import {
  MAX_CLASSWORK,
  MAX_PARTICIPATION,
  MAX_SESSION_SCORE,
  attendanceMark,
  sessionScore,
} from './scoring';

describe('attendanceMark', () => {
  it('scores present at 15, late at 5, absent at 0', () => {
    expect(attendanceMark('present')).toBe(15);
    expect(attendanceMark('late')).toBe(5);
    expect(attendanceMark('absent')).toBe(0);
  });
});

describe('sessionScore', () => {
  it('caps a perfect session at 50', () => {
    expect(MAX_SESSION_SCORE).toBe(50);
    expect(
      sessionScore({
        attendance: 'present',
        participation: MAX_PARTICIPATION,
        classwork: MAX_CLASSWORK,
      }),
    ).toBe(50);
  });

  it('awards partial credit for a late student', () => {
    expect(sessionScore({ attendance: 'late', participation: 10, classwork: 5 })).toBe(20);
  });

  it('zeroes the whole session when the student was absent', () => {
    expect(
      sessionScore({
        attendance: 'absent',
        participation: MAX_PARTICIPATION,
        classwork: MAX_CLASSWORK,
      }),
    ).toBe(0);
  });

  it('clamps scores above their maximum', () => {
    expect(sessionScore({ attendance: 'present', participation: 999, classwork: 999 })).toBe(50);
  });

  it('treats negative and non-finite scores as zero', () => {
    expect(sessionScore({ attendance: 'present', participation: -5, classwork: Number.NaN })).toBe(
      15,
    );
  });

  it('truncates fractional scores', () => {
    expect(sessionScore({ attendance: 'present', participation: 10.9, classwork: 4.2 })).toBe(29);
  });
});
