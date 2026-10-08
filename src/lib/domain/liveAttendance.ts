import type { LiveClassCount } from '@/lib/data/repository';

/** The figures a class is judged on for a Sunday's highlights. */
export interface ClassTally {
  className: string;
  categoryName: string;
  enrolled: number;
  /** Students present or late. */
  attended: number;
  visitors: number;
}

/**
 * The classes leading one Sunday, each list holding every class that shares the top figure so a tie
 * reads as a tie rather than as whichever class sorted first. A list is empty when no class has
 * anything to lead with yet.
 */
export interface SundayHighlights<T extends ClassTally> {
  mostAttended: T[];
  /** Attended as a share of the roll, so a small full class can beat a large half-empty one. */
  bestTurnout: T[];
  mostVisitors: T[];
}

export function sundayHighlights<T extends ClassTally>(rows: readonly T[]): SundayHighlights<T> {
  return {
    mostAttended: leaders(rows, (row) => row.attended > 0, (a, b) => a.attended - b.attended),
    // Cross-multiplied rather than divided, so 10 of 12 and 5 of 6 tie exactly instead of being
    // separated by a rounding error.
    bestTurnout: leaders(
      rows,
      (row) => row.enrolled > 0 && row.attended > 0,
      (a, b) => a.attended * b.enrolled - b.attended * a.enrolled,
    ),
    mostVisitors: leaders(rows, (row) => row.visitors > 0, (a, b) => a.visitors - b.visitors),
  };
}

/** Whole percent of the roll that came. */
export function turnoutPercent(row: Pick<ClassTally, 'enrolled' | 'attended'>): number {
  return row.enrolled === 0 ? 0 : Math.round((row.attended / row.enrolled) * 100);
}

function leaders<T extends ClassTally>(
  rows: readonly T[],
  qualifies: (row: T) => boolean,
  compare: (a: T, b: T) => number,
): T[] {
  const eligible = rows.filter(qualifies);
  const best = eligible.reduce<T | null>(
    (top, row) => (top === null || compare(row, top) > 0 ? row : top),
    null,
  );
  if (best === null) return [];

  return eligible
    .filter((row) => compare(row, best) === 0)
    .sort((a, b) => a.className.localeCompare(b.className));
}

export interface LiveTotals {
  /** Everyone in Sunday school: students who came and visitors. */
  headcount: number;
  students: number;
  visitors: number;
  enrolled: number;
  classes: number;
  /** Classes with at least one mark, which says how far through the morning the count is. */
  classesMarking: number;
}

export function liveTotals(rows: readonly LiveClassCount[]): LiveTotals {
  const students = rows.reduce((sum, row) => sum + row.attended, 0);
  const visitors = rows.reduce((sum, row) => sum + row.visitors, 0);

  return {
    headcount: students + visitors,
    students,
    visitors,
    enrolled: rows.reduce((sum, row) => sum + row.enrolled, 0),
    classes: rows.length,
    classesMarking: rows.filter((row) => row.marked > 0).length,
  };
}

/** Students who came in one category, against its roll. */
export interface CategoryCount {
  categoryName: string;
  attended: number;
  enrolled: number;
}

/**
 * Students who came, per category, in the order the categories arrive — the count function already
 * returns them in display order. Visitors are left out: they are summed once across every class, so
 * the categories plus visitors add up to exactly the headcount.
 */
export function liveByCategory(rows: readonly LiveClassCount[]): CategoryCount[] {
  const byName = new Map<string, CategoryCount>();

  for (const row of rows) {
    const entry = byName.get(row.categoryName);
    if (entry === undefined) {
      byName.set(row.categoryName, {
        categoryName: row.categoryName,
        attended: row.attended,
        enrolled: row.enrolled,
      });
    } else {
      entry.attended += row.attended;
      entry.enrolled += row.enrolled;
    }
  }

  return [...byName.values()];
}
