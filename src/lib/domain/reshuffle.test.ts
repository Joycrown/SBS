import { describe, expect, it } from 'vitest';
import type { Gender } from '@/lib/data/types';
import {
  countRepeatPlacements,
  nameClasses,
  planReshuffle,
  planTotals,
  type ShuffleCandidate,
} from './reshuffle';

function candidates(count: number, femaleShare = 0.5): ShuffleCandidate[] {
  return Array.from({ length: count }, (_, index) => ({
    studentId: `student-${index}`,
    fullName: `Student ${String(index).padStart(3, '0')}`,
    gender: (index < Math.round(count * femaleShare) ? 'female' : 'male') as Gender,
    attendedCount: index % 14,
    previousClassId: index % 3 === 0 ? 'class-a' : 'class-b',
  }));
}

const OPTIONS = { classCount: 4, studentsPerClass: 13, categoryName: 'Adults', seed: 42 };

describe('planReshuffle', () => {
  it('places every student when there is room', () => {
    const plan = planReshuffle(candidates(48), OPTIONS);

    expect(planTotals(plan).placed).toBe(48);
    expect(plan.unplaced).toEqual([]);
  });

  it('never loses or duplicates a student', () => {
    const people = candidates(47);
    const plan = planReshuffle(people, OPTIONS);
    const ids = [...plan.classes.flatMap((c) => c.students), ...plan.unplaced].map(
      (s) => s.studentId,
    );

    expect(new Set(ids).size).toBe(people.length);
    expect(ids).toHaveLength(people.length);
  });

  it('puts each student in exactly one class', () => {
    const plan = planReshuffle(candidates(40), OPTIONS);
    const ids = plan.classes.flatMap((c) => c.students.map((s) => s.studentId));

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('creates the requested number of classes', () => {
    expect(planReshuffle(candidates(40), OPTIONS).classes).toHaveLength(4);
  });

  it('distributes the remainder instead of overfilling one class', () => {
    // 47 across 4 classes should land 12,12,12,11 — never 13,13,13,8.
    const totals = planTotals(planReshuffle(candidates(47), OPTIONS));

    expect(totals.largestClass - totals.smallestClass).toBeLessThanOrEqual(1);
  });

  it('keeps class sizes within one of each other for many counts', () => {
    for (const count of [12, 25, 33, 41, 50]) {
      const totals = planTotals(planReshuffle(candidates(count), OPTIONS));
      expect(totals.largestClass - totals.smallestClass).toBeLessThanOrEqual(1);
    }
  });

  it('spreads gender evenly across the proposed classes', () => {
    const plan = planReshuffle(candidates(48), OPTIONS);

    for (const proposed of plan.classes) {
      expect(Math.abs(proposed.maleCount - proposed.femaleCount)).toBeLessThanOrEqual(2);
    }
  });

  it('keeps the gender ratio close even with an uneven intake', () => {
    const totals = planTotals(planReshuffle(candidates(45, 0.7), OPTIONS));

    expect(totals.genderSpread).toBeLessThanOrEqual(0.35);
  });

  it('spreads prior attendance rather than clustering it', () => {
    const plan = planReshuffle(candidates(48), OPTIONS);
    const averages = plan.classes.map((proposed) => proposed.averageAttendance);

    expect(Math.max(...averages) - Math.min(...averages)).toBeLessThan(3);
  });

  it('is deterministic for a given seed', () => {
    const people = candidates(40);
    const first = planReshuffle(people, OPTIONS);
    const second = planReshuffle(people, OPTIONS);

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('produces a different arrangement for a different seed', () => {
    const people = candidates(40);
    const first = planReshuffle(people, OPTIONS);
    const second = planReshuffle(people, { ...OPTIONS, seed: 99 });

    expect(JSON.stringify(first)).not.toBe(JSON.stringify(second));
  });

  it('reports overflow rather than exceeding capacity', () => {
    const plan = planReshuffle(candidates(60), { ...OPTIONS, studentsPerClass: 12 });
    const totals = planTotals(plan);

    expect(totals.placed).toBe(48);
    expect(totals.unplaced).toBe(12);
  });

  it('spreads overflow instead of emptying one class', () => {
    const plan = planReshuffle(candidates(60), { ...OPTIONS, studentsPerClass: 12 });
    const totals = planTotals(plan);

    expect(totals.largestClass - totals.smallestClass).toBeLessThanOrEqual(1);
  });

  it('sorts each proposed class by name for review', () => {
    for (const proposed of planReshuffle(candidates(40), OPTIONS).classes) {
      const names = proposed.students.map((s) => s.fullName);
      expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
    }
  });

  it('names classes with letters from the category', () => {
    const plan = planReshuffle(candidates(20), OPTIONS);

    expect(plan.classes.map((c) => c.name)).toEqual([
      'Adults A',
      'Adults B',
      'Adults C',
      'Adults D',
    ]);
  });

  it('deals into the classes the year already has, by name', () => {
    const plan = planReshuffle(candidates(20), {
      ...OPTIONS,
      classCount: 3,
      classNames: ['Adults A', 'Youth P', 'Adults Q'],
    });

    expect(plan.classes.map((c) => c.name)).toEqual(['Adults A', 'Youth P', 'Adults Q']);
  });

  it('names extra classes with letters nobody in the category uses', () => {
    const plan = planReshuffle(candidates(20), {
      ...OPTIONS,
      classCount: 4,
      classNames: ['Adults A', 'Adults C'],
      takenNames: ['Adults B'],
    });

    expect(plan.classes.map((c) => c.name)).toEqual([
      'Adults A',
      'Adults C',
      'Adults D',
      'Adults E',
    ]);
  });

  it('handles an empty intake', () => {
    const plan = planReshuffle([], OPTIONS);

    expect(plan.classes).toHaveLength(4);
    expect(planTotals(plan).placed).toBe(0);
  });

  it('leaves everyone unplaced when no classes are requested', () => {
    const plan = planReshuffle(candidates(10), { ...OPTIONS, classCount: 0 });

    expect(plan.classes).toEqual([]);
    expect(plan.unplaced).toHaveLength(10);
  });
});

describe('nameClasses', () => {
  it('uses only as many existing names as classes requested', () => {
    expect(nameClasses(1, 'Adults', ['Adults A', 'Adults B'])).toEqual(['Adults A']);
  });

  it('treats taken names case-insensitively', () => {
    expect(nameClasses(1, 'Adults', [], ['adults a'])).toEqual(['Adults B']);
  });

  it('runs on past Z without colliding', () => {
    const names = nameClasses(28, 'Adults');

    expect(names[25]).toBe('Adults Z');
    expect(names[26]).toBe('Adults AA');
    expect(new Set(names).size).toBe(28);
  });
});

describe('countRepeatPlacements', () => {
  it('counts students landing back in last year class', () => {
    const plan = planReshuffle(candidates(40), OPTIONS);
    const mapping = new Map(plan.classes.map((proposed) => [proposed.index, 'class-a']));

    const repeats = countRepeatPlacements(plan, mapping);
    const fromClassA = plan.classes
      .flatMap((c) => c.students)
      .filter((s) => s.previousClassId === 'class-a').length;

    expect(repeats).toBe(fromClassA);
  });

  it('counts nothing when no proposed class maps to a previous one', () => {
    const plan = planReshuffle(candidates(40), OPTIONS);

    expect(countRepeatPlacements(plan, new Map())).toBe(0);
  });
});
