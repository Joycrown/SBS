import { describe, expect, it } from 'vitest';
import type { ChurchTime } from './clock';
import { formatMinutes, isEditable, minutesRemaining, sessionAccess } from './sessionAccess';

const SUNDAY = '2026-09-06';

function at(date: string, time: string): ChurchTime {
  return { date, time };
}

describe('sessionAccess', () => {
  it('opens on the session Sunday itself', () => {
    expect(sessionAccess(SUNDAY, at(SUNDAY, '00:00'))).toBe('editable');
    expect(sessionAccess(SUNDAY, at(SUNDAY, '08:30'))).toBe('editable');
  });

  it('stays open through 10:14 and closes at 10:15', () => {
    expect(sessionAccess(SUNDAY, at(SUNDAY, '10:14'))).toBe('editable');
    expect(sessionAccess(SUNDAY, at(SUNDAY, '10:15'))).toBe('closed');
    expect(sessionAccess(SUNDAY, at(SUNDAY, '18:00'))).toBe('closed');
  });

  it('stays closed for the rest of the week and after', () => {
    expect(sessionAccess(SUNDAY, at('2026-09-07', '09:00'))).toBe('closed');
    expect(sessionAccess(SUNDAY, at('2026-09-12', '09:00'))).toBe('closed');
    expect(sessionAccess(SUNDAY, at('2027-01-01', '09:00'))).toBe('closed');
  });

  it('treats a later Sunday as future', () => {
    expect(sessionAccess('2026-09-13', at(SUNDAY, '09:00'))).toBe('future');
    expect(sessionAccess('2026-10-04', at(SUNDAY, '09:00'))).toBe('future');
  });

  it('leaves exactly one Sunday editable on a Sunday morning', () => {
    const sundays = ['2026-08-30', '2026-09-06', '2026-09-13', '2026-09-20'];

    for (const today of sundays) {
      const open = sundays.filter((sunday) => isEditable(sunday, at(today, '09:00')));
      expect(open).toEqual([today]);
    }
  });

  it('leaves none editable on a weekday or a Sunday afternoon', () => {
    const sundays = ['2026-08-30', '2026-09-06', '2026-09-13'];

    expect(sundays.filter((sunday) => isEditable(sunday, at('2026-09-09', '09:00')))).toEqual([]);
    expect(sundays.filter((sunday) => isEditable(sunday, at(SUNDAY, '12:00')))).toEqual([]);
  });
});

describe('minutesRemaining', () => {
  it('counts down to 10:15', () => {
    expect(minutesRemaining(SUNDAY, at(SUNDAY, '08:00'))).toBe(135);
    expect(minutesRemaining(SUNDAY, at(SUNDAY, '10:14'))).toBe(1);
  });

  it('reports nothing left once closed or still future', () => {
    expect(minutesRemaining(SUNDAY, at(SUNDAY, '10:15'))).toBe(0);
    expect(minutesRemaining('2026-09-13', at(SUNDAY, '09:00'))).toBe(0);
  });
});

describe('formatMinutes', () => {
  it('reads as hours and minutes', () => {
    expect(formatMinutes(135)).toBe('2 hours 15 minutes');
    expect(formatMinutes(60)).toBe('1 hour');
    expect(formatMinutes(1)).toBe('1 minute');
    expect(formatMinutes(0)).toBe('0 minutes');
  });
});

describe('open marking', () => {
  it('opens every Sunday, past and future, at any time', () => {
    expect(sessionAccess('2026-08-30', at(SUNDAY, '18:00'), true)).toBe('editable');
    expect(sessionAccess('2026-10-04', at(SUNDAY, '09:00'), true)).toBe('editable');
    expect(isEditable(SUNDAY, at('2026-09-09', '23:59'), true)).toBe(true);
  });

  it('keeps the real rule when switched off', () => {
    expect(sessionAccess('2026-08-30', at(SUNDAY, '09:00'), false)).toBe('closed');
    expect(sessionAccess('2026-10-04', at(SUNDAY, '09:00'), false)).toBe('future');
  });

  it('is off unless the deployment switches it on', () => {
    // The test run sets no NEXT_PUBLIC_OPEN_MARKING, so the default must be the real rule.
    expect(sessionAccess(SUNDAY, at(SUNDAY, '10:15'))).toBe('closed');
  });
});
