import type { Gender, Uuid } from '@/lib/data/types';
import { createRandom } from './random';

export interface ShuffleCandidate {
  studentId: Uuid;
  fullName: string;
  gender: Gender;
  /** Sundays attended last year, used to spread strong and weak attendance evenly. */
  attendedCount: number;
  previousClassId: Uuid | null;
}

export interface ProposedClass {
  index: number;
  name: string;
  students: ShuffleCandidate[];
  maleCount: number;
  femaleCount: number;
  averageAttendance: number;
}

export interface ShufflePlan {
  classes: ProposedClass[];
  unplaced: ShuffleCandidate[];
}

export interface ShuffleOptions {
  classCount: number;
  studentsPerClass: number;
  categoryName: string;
  /** Fixed seed keeps a preview stable until the Super Admin asks for another. */
  seed: number;
  /**
   * The classes the year already has, in the order they are filled. Students are dealt into these
   * first, by name, so the classes carried over from last year are the ones that receive them.
   */
  classNames?: readonly string[];
  /**
   * Every name already taken in the category this year, archived classes included. A class the
   * plan needs beyond `classNames` is given the next letter that none of these use.
   */
  takenNames?: readonly string[];
}

/**
 * Names for `count` classes: the existing ones first, then `<Category> <letter>` for any more,
 * skipping letters already in use so a new class can never land on an existing one's name.
 */
export function nameClasses(
  count: number,
  categoryName: string,
  existing: readonly string[] = [],
  taken: readonly string[] = [],
): string[] {
  const names = existing.slice(0, Math.max(0, count));
  const used = new Set([...existing, ...taken].map((name) => name.toLowerCase()));

  for (let letter = 0; names.length < count; letter += 1) {
    // Past Z the letters run on as AA, AB…, which no school will reach but which never collides.
    const suffix =
      letter < 26
        ? String.fromCharCode(65 + letter)
        : `${String.fromCharCode(64 + Math.floor(letter / 26))}${String.fromCharCode(65 + (letter % 26))}`;
    const candidate = `${categoryName} ${suffix}`;
    if (used.has(candidate.toLowerCase())) continue;

    used.add(candidate.toLowerCase());
    names.push(candidate);
  }

  return names;
}

/**
 * Balances on gender and prior attendance, per DECISIONS.md. Students are dealt round-robin from
 * an attendance-ordered list within each gender, so every class receives a similar spread of both.
 * Repeat placement in the same class is allowed and is not treated as a failure.
 */
export function planReshuffle(
  candidates: readonly ShuffleCandidate[],
  options: ShuffleOptions,
): ShufflePlan {
  const { classCount, studentsPerClass, categoryName, seed } = options;

  if (classCount <= 0) {
    return { classes: [], unplaced: [...candidates] };
  }

  const names = nameClasses(classCount, categoryName, options.classNames, options.takenNames);
  const random = createRandom(seed);

  const byGender = (gender: Gender): ShuffleCandidate[] =>
    candidates
      .filter((candidate) => candidate.gender === gender)
      // Jitter breaks ties so equal-attendance students are not always dealt in the same order.
      .map((candidate) => ({ candidate, key: candidate.attendedCount + random() }))
      .sort((a, b) => b.key - a.key)
      .map((entry) => entry.candidate);

  const buckets: ShuffleCandidate[][] = Array.from({ length: classCount }, () => []);

  // Serpentine dealing: 0,1,2,2,1,0 — keeps totals even when the count does not divide cleanly.
  let cursor = 0;
  for (const gender of ['female', 'male'] as const) {
    for (const candidate of byGender(gender)) {
      const lap = Math.floor(cursor / classCount);
      const offset = cursor % classCount;
      const index = lap % 2 === 0 ? offset : classCount - 1 - offset;

      buckets[index]?.push(candidate);
      cursor += 1;
    }
  }

  const capacity = studentsPerClass * classCount;
  const unplaced: ShuffleCandidate[] = [];

  if (candidates.length > capacity) {
    // Trim the largest buckets first so overflow spreads rather than emptying one class.
    while (buckets.flat().length > capacity) {
      const largest = buckets.reduce((best, bucket) =>
        bucket.length > best.length ? bucket : best,
      );
      const removed = largest.pop();
      if (removed === undefined) break;
      unplaced.push(removed);
    }
  }

  const classes = buckets.map<ProposedClass>((students, index) => {
    const maleCount = students.filter((student) => student.gender === 'male').length;
    const attendanceSum = students.reduce((sum, student) => sum + student.attendedCount, 0);

    return {
      index,
      name: names[index] ?? `${categoryName} ${String.fromCharCode(65 + index)}`,
      students: [...students].sort((a, b) => a.fullName.localeCompare(b.fullName)),
      maleCount,
      femaleCount: students.length - maleCount,
      averageAttendance: students.length === 0 ? 0 : attendanceSum / students.length,
    };
  });

  return { classes, unplaced };
}

/**
 * How many students land in the class they were in last year. Repeat placement is permitted, so
 * this is reported for information rather than prevented.
 */
export function countRepeatPlacements(
  plan: ShufflePlan,
  classIdByIndex: ReadonlyMap<number, Uuid>,
): number {
  return plan.classes.reduce((total, proposed) => {
    const targetId = classIdByIndex.get(proposed.index);
    if (targetId === undefined) return total;

    return total + proposed.students.filter((s) => s.previousClassId === targetId).length;
  }, 0);
}

export function planTotals(plan: ShufflePlan): {
  placed: number;
  unplaced: number;
  largestClass: number;
  smallestClass: number;
  genderSpread: number;
} {
  const sizes = plan.classes.map((proposed) => proposed.students.length);
  const ratios = plan.classes
    .filter((proposed) => proposed.students.length > 0)
    .map((proposed) => proposed.maleCount / proposed.students.length);

  return {
    placed: sizes.reduce((sum, size) => sum + size, 0),
    unplaced: plan.unplaced.length,
    largestClass: sizes.length === 0 ? 0 : Math.max(...sizes),
    smallestClass: sizes.length === 0 ? 0 : Math.min(...sizes),
    genderSpread: ratios.length === 0 ? 0 : Math.max(...ratios) - Math.min(...ratios),
  };
}
