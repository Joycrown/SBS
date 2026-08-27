import { describe, expect, it } from 'vitest';
import { isSunday } from './calendar';
import { DEFAULT_QUARTERS, canActivateYear, previewSchoolYear } from './schoolYear';

describe('previewSchoolYear', () => {
  it('starts on the first Sunday on or after the given date', () => {
    expect(previewSchoolYear('2026-08-02').startsOn).toBe('2026-08-02');
    expect(previewSchoolYear('2026-08-03').startsOn).toBe('2026-08-09');
  });

  it('lays out four quarters', () => {
    expect(previewSchoolYear('2026-08-02').quarters).toHaveLength(4);
  });

  it('gives each quarter its lessons plus a revision Sunday', () => {
    for (const quarter of previewSchoolYear('2026-08-02').quarters) {
      expect(quarter.weeks).toBe(quarter.lessonCount + 1);
    }
  });

  it('totals 52 to 56 Sundays for a year', () => {
    const total = previewSchoolYear('2026-08-02').totalSundays;

    expect(total).toBeGreaterThanOrEqual(52);
    expect(total).toBeLessThanOrEqual(56);
  });

  it('totals 54 for the default 13-12-13-12 split', () => {
    expect(previewSchoolYear('2026-08-02').totalSundays).toBe(54);
  });

  it('schedules every generated date on a Sunday', () => {
    for (const quarter of previewSchoolYear('2026-08-02').quarters) {
      expect(quarter.sundays.every(isSunday)).toBe(true);
    }
  });

  it('runs quarters back to back without overlap or a gap', () => {
    const quarters = previewSchoolYear('2026-08-02').quarters;

    quarters.slice(1).forEach((quarter, index) => {
      const previous = quarters[index];
      if (previous === undefined) throw new Error('missing previous quarter');

      const expectedStart = new Date(Date.parse(`${previous.endsOn}T00:00:00Z`) + 604_800_000);
      expect(quarter.startsOn).toBe(expectedStart.toISOString().slice(0, 10));
    });
  });

  it('ends on the last Sunday of the fourth quarter', () => {
    const preview = previewSchoolYear('2026-08-02');

    expect(preview.endsOn).toBe(preview.quarters[3]?.endsOn);
  });

  it('honours a custom lesson split', () => {
    const preview = previewSchoolYear('2026-08-02', [
      { ordinal: 1, label: 'Q1', lessonCount: 12 },
      { ordinal: 2, label: 'Q2', lessonCount: 12 },
      { ordinal: 3, label: 'Q3', lessonCount: 12 },
      { ordinal: 4, label: 'Q4', lessonCount: 12 },
    ]);

    expect(preview.totalSundays).toBe(52);
  });

  it('generates as many Sundays as it reports', () => {
    const preview = previewSchoolYear('2026-08-02', DEFAULT_QUARTERS);
    const generated = preview.quarters.flatMap((quarter) => quarter.sundays);

    expect(generated).toHaveLength(preview.totalSundays);
    expect(new Set(generated).size).toBe(generated.length);
  });
});

describe('canActivateYear', () => {
  const base = {
    hasActiveYear: false,
    quarterCount: 4,
    freeThursdayAllowance: 5,
    weeklyGrantAllowance: 2,
  };

  it('allows activation with four quarters and no active year', () => {
    expect(canActivateYear(base)).toEqual({ canActivate: true, block: null });
  });

  it('refuses while another year is active', () => {
    expect(canActivateYear({ ...base, hasActiveYear: true }).block).toBe('another_active');
  });

  it('refuses without exactly four quarters', () => {
    expect(canActivateYear({ ...base, quarterCount: 3 }).block).toBe('no_quarters');
    expect(canActivateYear({ ...base, quarterCount: 5 }).block).toBe('no_quarters');
  });

  it('refuses a negative allowance', () => {
    expect(canActivateYear({ ...base, freeThursdayAllowance: -1 }).block).toBe('bad_allowance');
    expect(canActivateYear({ ...base, weeklyGrantAllowance: -1 }).block).toBe('bad_allowance');
  });

  it('allows a zero allowance, which simply means no free Thursdays', () => {
    expect(canActivateYear({ ...base, freeThursdayAllowance: 0 }).canActivate).toBe(true);
  });

  it('reports an active year ahead of other problems', () => {
    expect(
      canActivateYear({ ...base, hasActiveYear: true, quarterCount: 2 }).block,
    ).toBe('another_active');
  });
});
