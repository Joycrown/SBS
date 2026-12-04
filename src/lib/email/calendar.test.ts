import { describe, expect, it } from 'vitest';
import { googleCalendarUrl, prepClassIcs, prepClassWindow } from './calendar';

const THURSDAY = '2026-12-03';
const JOIN = 'https://sbs.example.org/me/prep/room';

describe('prepClassWindow', () => {
  it('runs 6pm to 7:30pm in Lagos, which is 17:00 to 18:30 UTC', () => {
    const { start, end } = prepClassWindow(THURSDAY);
    expect(start.toISOString()).toBe('2026-12-03T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-03T18:30:00.000Z');
  });
});

describe('googleCalendarUrl', () => {
  it('fills in the class times and the room', () => {
    const url = new URL(googleCalendarUrl(THURSDAY, JOIN));
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('dates')).toBe('20261203T170000Z/20261203T183000Z');
    expect(url.searchParams.get('location')).toBe(JOIN);
  });
});

describe('prepClassIcs', () => {
  const ics = prepClassIcs(THURSDAY, JOIN, new Date('2026-12-03T15:00:00Z'));

  it('holds one event at the class times, with a reminder before it', () => {
    expect(ics).toContain('DTSTART:20261203T170000Z');
    expect(ics).toContain('DTEND:20261203T183000Z');
    expect(ics).toContain('TRIGGER:-PT30M');
  });

  it('keys the event on the date, so adding it twice updates one entry', () => {
    expect(ics).toContain(`UID:prep-${THURSDAY}@sbs-portal`);
  });

  it('ends every line in CRLF, as the format requires', () => {
    expect(ics.split('\r\n').length).toBeGreaterThan(10);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });
});
