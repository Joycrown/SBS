import { describe, expect, it } from 'vitest';
import { closesOn, daysRemaining, isEditable, sessionAccess } from './sessionAccess';

const SUNDAY = '2026-09-06';

describe('sessionAccess', () => {
  it('opens on the session Sunday itself', () => {
    expect(sessionAccess(SUNDAY, SUNDAY)).toBe('editable');
  });

  it('stays open through the following Saturday', () => {
    for (const today of [
      '2026-09-07',
      '2026-09-08',
      '2026-09-09',
      '2026-09-10',
      '2026-09-11',
      '2026-09-12',
    ]) {
      expect(sessionAccess(SUNDAY, today)).toBe('editable');
    }
  });

  it('closes once the next Sunday arrives', () => {
    expect(sessionAccess(SUNDAY, '2026-09-13')).toBe('closed');
  });

  it('stays closed thereafter', () => {
    expect(sessionAccess(SUNDAY, '2026-09-20')).toBe('closed');
    expect(sessionAccess(SUNDAY, '2027-01-01')).toBe('closed');
  });

  it('treats a later Sunday as future', () => {
    expect(sessionAccess('2026-09-13', SUNDAY)).toBe('future');
    expect(sessionAccess('2026-10-04', SUNDAY)).toBe('future');
  });

  it('leaves exactly one Sunday editable at any moment', () => {
    const sundays = ['2026-08-30', '2026-09-06', '2026-09-13', '2026-09-20'];

    for (const today of sundays) {
      const open = sundays.filter((sunday) => isEditable(sunday, today));
      expect(open).toEqual([today]);
    }
  });

  it('leaves one editable on a weekday too', () => {
    const sundays = ['2026-08-30', '2026-09-06', '2026-09-13'];
    const open = sundays.filter((sunday) => isEditable(sunday, '2026-09-09'));

    expect(open).toEqual(['2026-09-06']);
  });
});

describe('daysRemaining', () => {
  it('counts down across the window', () => {
    expect(daysRemaining(SUNDAY, SUNDAY)).toBe(7);
    expect(daysRemaining(SUNDAY, '2026-09-10')).toBe(3);
    expect(daysRemaining(SUNDAY, '2026-09-12')).toBe(1);
  });

  it('reports nothing left once closed or still future', () => {
    expect(daysRemaining(SUNDAY, '2026-09-13')).toBe(0);
    expect(daysRemaining('2026-09-20', SUNDAY)).toBe(0);
  });
});

describe('closesOn', () => {
  it('closes on the following Sunday', () => {
    expect(closesOn(SUNDAY)).toBe('2026-09-13');
  });
});
