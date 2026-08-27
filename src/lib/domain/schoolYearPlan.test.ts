import { describe, expect, it } from 'vitest';
import { isSunday, prepDateForSunday } from './calendar';
import { planSchoolYear, QUARTERS_PER_YEAR } from './schoolYearPlan';

describe('planSchoolYear', () => {
  it('lays out four quarters from the first Sunday', () => {
    const plan = planSchoolYear('2026-08-02');

    expect(plan.quarters).toHaveLength(QUARTERS_PER_YEAR);
    expect(plan.startsOn).toBe('2026-08-02');
    expect(plan.quarters.map((quarter) => quarter.ordinal)).toEqual([1, 2, 3, 4]);
  });

  it('gives each quarter its lessons plus a closing revision Sunday', () => {
    const plan = planSchoolYear('2026-08-02', [13, 12, 13, 12]);

    expect(plan.quarters.map((quarter) => quarter.sundays.length)).toEqual([14, 13, 14, 13]);
    expect(plan.quarters.map((quarter) => quarter.lessonCount)).toEqual([13, 12, 13, 12]);
  });

  it('makes every session date a Sunday', () => {
    const plan = planSchoolYear('2026-08-02');

    for (const quarter of plan.quarters) {
      for (const sunday of quarter.sundays) {
        expect(isSunday(sunday), sunday).toBe(true);
      }
    }
  });

  it('never lets two quarters claim the same date', () => {
    const plan = planSchoolYear('2026-08-02', [12, 13, 12, 13]);

    for (const [index, quarter] of plan.quarters.entries()) {
      const next = plan.quarters[index + 1];
      if (next === undefined) continue;

      expect(quarter.endsOn < next.startsOn).toBe(true);
    }
  });

  it('leaves no gap between quarters, so a 12-lesson quarter shortens the year', () => {
    const short = planSchoolYear('2026-08-02', [12, 12, 12, 12]);
    const long = planSchoolYear('2026-08-02', [13, 13, 13, 13]);

    // Four quarters, one week shorter each: the year ends four weeks earlier.
    expect(short.endsOn < long.endsOn).toBe(true);
    expect(short.quarters.flatMap((quarter) => quarter.sundays)).toHaveLength(52);
    expect(long.quarters.flatMap((quarter) => quarter.sundays)).toHaveLength(56);
  });

  it('gives every Sunday a Thursday in the same week', () => {
    const plan = planSchoolYear('2026-08-02');
    const sundays = plan.quarters.flatMap((quarter) => quarter.sundays);

    expect(plan.thursdays).toHaveLength(sundays.length);
    for (const [index, thursday] of plan.thursdays.entries()) {
      expect(thursday.date).toBe(prepDateForSunday(sundays[index]!));
    }
  });

  it('issues no duplicate dates across the year', () => {
    const plan = planSchoolYear('2026-08-02');
    const sundays = plan.quarters.flatMap((quarter) => quarter.sundays);
    const thursdays = plan.thursdays.map((thursday) => thursday.date);

    expect(new Set(sundays).size).toBe(sundays.length);
    expect(new Set(thursdays).size).toBe(thursdays.length);
  });

  it('covers the whole span it declares', () => {
    const plan = planSchoolYear('2026-08-02');
    const sundays = plan.quarters.flatMap((quarter) => quarter.sundays);

    expect(sundays[0]).toBe(plan.startsOn);
    expect(sundays[sundays.length - 1]! <= plan.endsOn).toBe(true);
  });
});
