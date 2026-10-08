import type { ClassSundayActivity } from '@/lib/data/repository';
import type { Category, DateOnly, Quarter } from '@/lib/data/types';
import { quarterSundays } from './calendar';

/** A Sunday of the school year, as the dashboard's picker offers it. */
export interface SundayOption {
  date: DateOnly;
  quarter: Quarter;
  /** Position within its quarter, matching the week number on every class's register. */
  weekOrdinal: number;
}

/**
 * Every Sunday of the year up to and including `today`, oldest first.
 *
 * Derived from the quarters, the same way the calendar was generated, rather than read back from
 * the sessions: that would be one row per class per Sunday only to learn a list of dates.
 */
export function sundaysToDate(quarters: readonly Quarter[], today: DateOnly): SundayOption[] {
  return [...quarters]
    .sort((a, b) => a.ordinal - b.ordinal)
    .flatMap((quarter) =>
      quarterSundays(quarter.startsOn, quarter.lessonCount).map((date, index) => ({
        date,
        quarter,
        weekOrdinal: index + 1,
      })),
    )
    .filter((option) => option.date <= today);
}

/** The year's first Sunday, for saying when there will be something to show. */
export function firstSundayOf(quarters: readonly Quarter[]): DateOnly | null {
  const first = [...quarters].sort((a, b) => a.ordinal - b.ordinal)[0];
  return first === undefined ? null : (quarterSundays(first.startsOn, first.lessonCount)[0] ?? null);
}

export type RegisterState ='complete' | 'partial' | 'not_taken' | 'no_students' | 'no_session';

export function markedCount(activity: ClassSundayActivity): number {
  return activity.onTimeCount + activity.lateNames.length + activity.absentNames.length;
}

/** Students who came, late or not. */
export function attendedCount(activity: ClassSundayActivity): number {
  return activity.onTimeCount + activity.lateNames.length;
}

/** How far a class got with its register that Sunday. */
export function registerState(activity: ClassSundayActivity): RegisterState {
  if (!activity.hasSession) return 'no_session';

  if (markedCount(activity) === 0) return activity.enrolled === 0 ? 'no_students' : 'not_taken';
  return activity.unmarkedNames.length === 0 ? 'complete' : 'partial';
}

/** One set of figures for any group of classes: the whole school, or a single category. */
export interface SundayTotals {
  /** Classes with a register to take: a session that Sunday and students on the roll. */
  registersDue: number;
  registersComplete: number;
  /** Classes with a session that Sunday, the denominator for offerings recorded. */
  sessions: number;
  enrolled: number;
  attended: number;
  late: number;
  absent: number;
  unmarked: number;
  marked: number;
  /**
   * Mean over every student marked rather than a mean of class means, so a class of six does not
   * weigh as much as a class of fifteen. Null when nobody was marked.
   */
  averageScore: number | null;
  visitors: number;
  firstVisits: number;
  offering: number;
  offeringsRecorded: number;
  workforce: number;
  /** Late counts as present: they came to teach. */
  workforcePresent: number;
  workforceAbsent: number;
  workforceUnmarked: number;
}

export function sundayTotals(classes: readonly ClassSundayActivity[]): SundayTotals {
  const totals: SundayTotals = {
    registersDue: 0,
    registersComplete: 0,
    sessions: 0,
    enrolled: 0,
    attended: 0,
    late: 0,
    absent: 0,
    unmarked: 0,
    marked: 0,
    averageScore: null,
    visitors: 0,
    firstVisits: 0,
    offering: 0,
    offeringsRecorded: 0,
    workforce: 0,
    workforcePresent: 0,
    workforceAbsent: 0,
    workforceUnmarked: 0,
  };
  let scoreSum = 0;

  for (const activity of classes) {
    const state = registerState(activity);
    const marked = markedCount(activity);

    if (state !== 'no_session' && state !== 'no_students') totals.registersDue += 1;
    if (state === 'complete') totals.registersComplete += 1;
    if (activity.hasSession) totals.sessions += 1;

    totals.enrolled += activity.enrolled;
    totals.attended += attendedCount(activity);
    totals.late += activity.lateNames.length;
    totals.absent += activity.absentNames.length;
    totals.unmarked += activity.unmarkedNames.length;
    totals.marked += marked;
    scoreSum += (activity.averageScore ?? 0) * marked;

    totals.visitors += activity.visitors.length;
    totals.firstVisits += activity.visitors.filter((visitor) => visitor.isFirstVisit).length;

    if (activity.offeringAmount !== null) {
      totals.offering += activity.offeringAmount;
      totals.offeringsRecorded += 1;
    }

    for (const member of activity.workforce) {
      totals.workforce += 1;
      if (member.status === null) totals.workforceUnmarked += 1;
      else if (member.status === 'absent') totals.workforceAbsent += 1;
      else totals.workforcePresent += 1;
    }
  }

  totals.averageScore = totals.marked === 0 ? null : scoreSum / totals.marked;
  return totals;
}

/** Classes grouped under their category, keeping the order they arrived in. */
export function groupByCategory(
  classes: readonly ClassSundayActivity[],
): Array<{ category: Category; classes: ClassSundayActivity[] }> {
  const groups = new Map<string, { category: Category; classes: ClassSundayActivity[] }>();

  for (const activity of classes) {
    const group = groups.get(activity.category.id);
    if (group === undefined) {
      groups.set(activity.category.id, { category: activity.category, classes: [activity] });
    } else {
      group.classes.push(activity);
    }
  }

  return [...groups.values()];
}
