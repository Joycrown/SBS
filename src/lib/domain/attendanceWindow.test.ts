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

  it('is closed to an attendance admin on any other day', () => {
    expect(prepMarkingOpen(at('2026-12-04', '09:00'), THURSDAY, false)).toBe(false);
    expect(prepMarkingOpen(at('2026-12-02', '20:00'), THURSDAY, false)).toBe(false);
  });

  it('stays open to a Super Admin from the Thursday on, with no closing time', () => {
    expect(prepMarkingOpen(at(THURSDAY, '19:30'), THURSDAY, true)).toBe(true);
    expect(prepMarkingOpen(at(THURSDAY, '23:59'), THURSDAY, true)).toBe(true);
    expect(prepMarkingOpen(at('2026-12-04', '00:00'), THURSDAY, true)).toBe(true);
    expect(prepMarkingOpen(at('2027-01-20', '10:00'), THURSDAY, true)).toBe(true);
  });

  it('is closed to everyone before the Thursday', () => {
    expect(prepMarkingOpen(at('2026-12-02', '20:00'), THURSDAY, true)).toBe(false);
  });
});

describe('prepMarkable', () => {
  const onSite = { isAlwaysRemote: false, isAttendingOnline: false };

  it('lets anyone be marked while open, including those the room records', () => {
    expect(prepMarkable(onSite)).toEqual({ canMark: true, block: null, online: null });
    expect(prepMarkable({ ...onSite, isAlwaysRemote: true })).toEqual({
      canMark: true,
      block: null,
      online: 'always_remote',
    });
    expect(prepMarkable({ ...onSite, isAttendingOnline: true }).canMark).toBe(true);
  });

  it('says why the room records someone, so bulk marking can leave them out', () => {
    expect(prepMarkable({ ...onSite, isAttendingOnline: true }).online).toBe('attending_online');
    expect(prepMarkable({ ...onSite, isCombined: true }).online).toBe('combined');
    // Always-remote is the reason that holds every week, so it wins over this Thursday's.
    expect(prepMarkable({ isAlwaysRemote: true, isAttendingOnline: true }).online).toBe(
      'always_remote',
    );
  });

  it('blocks a closed Thursday, and still says who the room records', () => {
    expect(prepMarkable({ ...onSite, isClosed: true })).toEqual({
      canMark: false,
      block: 'closed',
      online: null,
    });
    expect(prepMarkable({ ...onSite, isAlwaysRemote: true, isClosed: true }).online).toBe(
      'always_remote',
    );
  });
});
