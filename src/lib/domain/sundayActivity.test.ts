import { describe, expect, it } from 'vitest';
import type { ClassSundayActivity } from '@/lib/data/repository';
import type { Category, Quarter } from '@/lib/data/types';
import {
  firstSundayOf,
  groupByCategory,
  registerState,
  sundaysToDate,
  sundayTotals,
} from './sundayActivity';

const ADULTS: Category = { id: 'cat-adults', code: 'adults', name: 'Adults', displayOrder: 1 };
const YOUTHS: Category = { id: 'cat-youths', code: 'youths', name: 'Youths', displayOrder: 2 };

function quarter(ordinal: 1 | 2, startsOn: string): Quarter {
  return {
    id: `q${ordinal}`,
    schoolYearId: 'year',
    ordinal,
    label: `Quarter ${ordinal}`,
    startsOn,
    endsOn: startsOn,
    lessonCount: 12,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

function activity(overrides: Partial<ClassSundayActivity> = {}): ClassSundayActivity {
  return {
    classId: 'class',
    className: 'Class A',
    category: ADULTS,
    hasSession: true,
    enrolled: 4,
    onTimeCount: 2,
    lateNames: ['Bola'],
    absentNames: ['Chidi'],
    unmarkedNames: [],
    visitors: [],
    averageScore: 30,
    offeringAmount: null,
    workforce: [],
    ...overrides,
  };
}

describe('sundaysToDate', () => {
  it('numbers weeks within each quarter and stops at today', () => {
    // Given out of order, as nothing promises the caller sorted them.
    const quarters = [quarter(2, '2026-11-01'), quarter(1, '2026-08-02')];
    const options = sundaysToDate(quarters, '2026-11-08');

    expect(options[0]).toMatchObject({ date: '2026-08-02', weekOrdinal: 1 });
    expect(options.at(-1)).toMatchObject({ date: '2026-11-08', weekOrdinal: 2 });
    expect(options.at(-1)?.quarter.ordinal).toBe(2);
  });

  it('is empty before the first Sunday', () => {
    expect(sundaysToDate([quarter(1, '2026-08-02')], '2026-08-01')).toEqual([]);
  });
});

describe('firstSundayOf', () => {
  it('takes the first quarter by ordinal, not by position', () => {
    expect(firstSundayOf([quarter(2, '2026-11-01'), quarter(1, '2026-08-05')])).toBe('2026-08-09');
  });

  it('is null for a year with no quarters', () => {
    expect(firstSundayOf([])).toBeNull();
  });
});

describe('registerState', () => {
  it('is complete when every student on the roll is marked', () => {
    expect(registerState(activity())).toBe('complete');
  });

  it('is partial while some students are unmarked', () => {
    expect(registerState(activity({ unmarkedNames: ['Dayo'] }))).toBe('partial');
  });

  it('is not taken when nobody is marked', () => {
    expect(
      registerState(
        activity({ onTimeCount: 0, lateNames: [], absentNames: [], unmarkedNames: ['Ada'] }),
      ),
    ).toBe('not_taken');
  });

  it('separates an empty class from one with no session', () => {
    const empty = { enrolled: 0, onTimeCount: 0, lateNames: [], absentNames: [] };

    expect(registerState(activity(empty))).toBe('no_students');
    expect(registerState(activity({ ...empty, hasSession: false }))).toBe('no_session');
  });
});

describe('sundayTotals', () => {
  it('weights the average score by students marked, not by class', () => {
    const totals = sundayTotals([
      activity({ averageScore: 40, onTimeCount: 8, lateNames: [], absentNames: [] }),
      activity({ averageScore: 10, onTimeCount: 2, lateNames: [], absentNames: [] }),
    ]);

    expect(totals.averageScore).toBe(34);
  });

  it('counts late workforce as present and an unmarked worker as neither', () => {
    const totals = sundayTotals([
      activity({
        workforce: [
          { profileId: 'a', fullName: 'A', position: 'teacher', status: 'late' },
          { profileId: 'b', fullName: 'B', position: 'teacher', status: 'absent' },
          { profileId: 'c', fullName: 'C', position: 'secretary', status: null },
        ],
      }),
    ]);

    expect(totals).toMatchObject({ workforce: 3, workforcePresent: 1, workforceAbsent: 1 });
    expect(totals.workforceUnmarked).toBe(1);
  });

  it('adds offerings only from classes that recorded one', () => {
    const totals = sundayTotals([
      activity({ offeringAmount: 1500 }),
      activity({ offeringAmount: null }),
      activity({ offeringAmount: 0 }),
    ]);

    expect(totals).toMatchObject({ offering: 1500, offeringsRecorded: 2, sessions: 3 });
  });

  it('leaves the average null when nobody was marked', () => {
    expect(sundayTotals([]).averageScore).toBeNull();
  });
});

describe('groupByCategory', () => {
  it('keeps the order categories first appear in', () => {
    const groups = groupByCategory([
      activity({ className: 'A1' }),
      activity({ className: 'A2' }),
      activity({ className: 'Y1', category: YOUTHS }),
    ]);

    expect(groups.map((group) => group.category.name)).toEqual(['Adults', 'Youths']);
    expect(groups[0]?.classes).toHaveLength(2);
  });
});
