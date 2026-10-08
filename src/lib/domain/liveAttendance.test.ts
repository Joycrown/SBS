import { describe, expect, it } from 'vitest';
import type { LiveClassCount } from '@/lib/data/repository';
import { liveByCategory, liveTotals, sundayHighlights, turnoutPercent } from './liveAttendance';

function row(className: string, overrides: Partial<LiveClassCount> = {}): LiveClassCount {
  return {
    classId: className,
    className,
    categoryName: 'Adults',
    enrolled: 10,
    marked: 10,
    attended: 8,
    visitors: 0,
    ...overrides,
  };
}

const names = (rows: readonly LiveClassCount[]): string[] => rows.map((entry) => entry.className);

describe('sundayHighlights', () => {
  it('names the class with the most students present', () => {
    const highlights = sundayHighlights([row('A', { attended: 9 }), row('B', { attended: 12 })]);

    expect(names(highlights.mostAttended)).toEqual(['B']);
  });

  it('judges turnout against the roll, so a small full class beats a large one', () => {
    const highlights = sundayHighlights([
      row('Large', { enrolled: 20, attended: 15 }),
      row('Small', { enrolled: 6, attended: 6 }),
    ]);

    expect(names(highlights.mostAttended)).toEqual(['Large']);
    expect(names(highlights.bestTurnout)).toEqual(['Small']);
  });

  it('shows a tie as a tie, including equal fractions of different rolls', () => {
    const highlights = sundayHighlights([
      row('B', { enrolled: 12, attended: 10 }),
      row('A', { enrolled: 6, attended: 5 }),
    ]);

    expect(names(highlights.bestTurnout)).toEqual(['A', 'B']);
  });

  it('leaves a highlight empty until a class has something to lead with', () => {
    const highlights = sundayHighlights([row('A', { attended: 0, visitors: 0, marked: 0 })]);

    expect(highlights).toEqual({ mostAttended: [], bestTurnout: [], mostVisitors: [] });
  });

  it('names the class with the most visitors', () => {
    const highlights = sundayHighlights([row('A', { visitors: 1 }), row('B', { visitors: 3 })]);

    expect(names(highlights.mostVisitors)).toEqual(['B']);
  });
});

describe('turnoutPercent', () => {
  it('rounds to a whole percent and is zero for an empty roll', () => {
    expect(turnoutPercent({ enrolled: 3, attended: 2 })).toBe(67);
    expect(turnoutPercent({ enrolled: 0, attended: 0 })).toBe(0);
  });
});

describe('liveTotals', () => {
  it('counts visitors in the headcount and classes that have begun marking', () => {
    const totals = liveTotals([
      row('A', { attended: 8, visitors: 2 }),
      row('B', { attended: 0, marked: 0, visitors: 0 }),
    ]);

    expect(totals).toEqual({
      headcount: 10,
      students: 8,
      visitors: 2,
      enrolled: 20,
      classes: 2,
      classesMarking: 1,
    });
  });
});

describe('liveByCategory', () => {
  it('adds classes up per category, in the order they arrive', () => {
    const rows = [
      row('Adults A', { categoryName: 'Adults', attended: 8, enrolled: 10 }),
      row('Adults B', { categoryName: 'Adults', attended: 6, enrolled: 9 }),
      row('Youths A', { categoryName: 'Youths', attended: 5, enrolled: 7 }),
    ];

    expect(liveByCategory(rows)).toEqual([
      { categoryName: 'Adults', attended: 14, enrolled: 19 },
      { categoryName: 'Youths', attended: 5, enrolled: 7 },
    ]);
  });

  it('adds up to the headcount once visitors are added', () => {
    const rows = [
      row('Adults A', { categoryName: 'Adults', attended: 8, visitors: 2 }),
      row('Youths A', { categoryName: 'Youths', attended: 5, visitors: 1 }),
    ];
    const students = liveByCategory(rows).reduce((sum, entry) => sum + entry.attended, 0);

    expect(students + liveTotals(rows).visitors).toBe(liveTotals(rows).headcount);
  });
});
