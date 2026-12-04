import { describe, expect, it } from 'vitest';
import type { ChurchTime } from './clock';
import { prepMarkable, prepMarkingOpen } from './attendanceWindow';

const THURSDAY = '2026-12-03';

function at(date: string, time: string): ChurchTime {
  return { date, time };
}

describe('prepMarkingOpen', () => {
  it('stays open for an attendance admin through 19:29 and closes at 19:30', () => {
    expect(prepMarkingOpen(at(THURSDAY, '17:00'), THURSDAY, false)).toBe(true);
    expect(prepMarkingOpen(at(THURSDAY, '19:29'), THURSDAY, false)).toBe(true);
    expect(prepMarkingOpen(at(THURSDAY, '19:30'), THURSDAY, false)).toBe(false);
    expect(prepMarkingOpen(at(THURSDAY, '23:00'), THURSDAY, false)).toBe(false);
  });

  it('gives a Super Admin until midnight', () => {
    expect(prepMarkingOpen(at(THURSDAY, '19:30'), THURSDAY, true)).toBe(true);
    expect(prepMarkingOpen(at(THURSDAY, '23:59'), THURSDAY, true)).toBe(true);
  });

  it('is closed to everyone on any other day', () => {
    expect(prepMarkingOpen(at('2026-12-04', '00:00'), THURSDAY, true)).toBe(false);
    expect(prepMarkingOpen(at('2026-12-02', '20:00'), THURSDAY, true)).toBe(false);
  });
});

describe('prepMarkable', () => {
  const open = { isAlwaysRemote: false, isAttendingOnline: false, recordedByRoom: false };

  it('blocks a closed Thursday', () => {
    expect(prepMarkable({ ...open, isClosed: true })).toEqual({ canMark: false, block: 'closed' });
  });

  it('still names the room as the reason for someone it records, after closing', () => {
    expect(prepMarkable({ ...open, recordedByRoom: true, isClosed: true }).block).toBe(
      'recorded_by_room',
    );
  });
});
