import { describe, expect, it } from 'vitest';
import { addDays, isSunday, nextSunday, prepDateForSunday, quarterSundays } from './calendar';

describe('nextSunday', () => {
  it('returns the same date when it is already a Sunday', () => {
    expect(nextSunday('2026-08-02')).toBe('2026-08-02');
  });

  it('advances to the following Sunday otherwise', () => {
    expect(nextSunday('2026-08-03')).toBe('2026-08-09');
    expect(nextSunday('2026-08-08')).toBe('2026-08-09');
  });
});

describe('quarterSundays', () => {
  it('yields 13 weeks for a 12-lesson quarter', () => {
    expect(quarterSundays('2026-08-02', 12)).toHaveLength(13);
  });

  it('yields 14 weeks for a 13-lesson quarter', () => {
    expect(quarterSundays('2026-08-02', 13)).toHaveLength(14);
  });

  it('spaces every generated date exactly one week apart on a Sunday', () => {
    const sundays = quarterSundays('2026-08-02', 13);

    expect(sundays.every(isSunday)).toBe(true);
    sundays.slice(1).forEach((date, index) => {
      expect(date).toBe(addDays(sundays[index] ?? '', 7));
    });
  });

  it('starts from the first Sunday on or after the quarter start', () => {
    expect(quarterSundays('2026-08-05', 12)[0]).toBe('2026-08-09');
  });
});

describe('prepDateForSunday', () => {
  it('resolves to the Thursday before the given Sunday', () => {
    expect(prepDateForSunday('2026-08-09')).toBe('2026-08-06');
  });
});
