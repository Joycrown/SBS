import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDate,
  isDateOnly,
  parseDateOnly,
  formatDateShort,
  isSunday,
  nextSunday,
  prepDateForSunday,
  quarterSundays,
} from './calendar';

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

describe('formatDate', () => {
  it('renders a stored date as a readable day', () => {
    expect(formatDate('2027-07-11')).toBe('11 July 2027');
  });

  it('does not shift the day at either end of the month', () => {
    expect(formatDate('2026-08-01')).toBe('1 August 2026');
    expect(formatDate('2026-08-31')).toBe('31 August 2026');
  });

  it('handles a leap day', () => {
    expect(formatDate('2028-02-29')).toBe('29 February 2028');
  });
});

describe('formatDateShort', () => {
  it('includes the weekday', () => {
    expect(formatDateShort('2027-07-11')).toBe('Sun 11 Jul 2027');
  });

  it('names the weekday a session actually falls on', () => {
    expect(formatDateShort('2026-08-02')).toBe('Sun 2 Aug 2026');
  });
});

describe('parseDateOnly', () => {
  it('names the offending value rather than failing deep inside a later call', () => {
    // An empty date field reaching a helper used to surface as "Invalid time value" from
    // toISOString, three calls further on, with nothing pointing back to the input.
    expect(() => parseDateOnly('')).toThrow(/is not a calendar date/);
    expect(() => parseDateOnly('not-a-date')).toThrow(/is not a calendar date/);
  });

  it('accepts a real date', () => {
    expect(parseDateOnly('2026-08-02').getUTCFullYear()).toBe(2026);
  });
});

describe('isDateOnly', () => {
  it('accepts a calendar date', () => {
    expect(isDateOnly('2026-08-02')).toBe(true);
  });

  it('rejects an empty or half-typed field', () => {
    expect(isDateOnly('')).toBe(false);
    expect(isDateOnly('2026-08')).toBe(false);
    expect(isDateOnly('2026')).toBe(false);
  });

  it('rejects a day that does not exist', () => {
    expect(isDateOnly('2026-02-30')).toBe(false);
    expect(isDateOnly('2026-13-01')).toBe(false);
  });
});
