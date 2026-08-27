import type { DateOnly } from '@/lib/data/types';
import { addDays, prepDateForSunday } from './calendar';

/** DECISIONS.md: 12 or 13 lessons, plus a closing revision Sunday, so 13 or 14 weeks. */
export const DEFAULT_LESSONS_PER_QUARTER = 13;
export const QUARTERS_PER_YEAR = 4;

export type LessonCount = 12 | 13;

export interface PlannedQuarter {
  ordinal: 1 | 2 | 3 | 4;
  label: string;
  startsOn: DateOnly;
  endsOn: DateOnly;
  lessonCount: number;
  sundays: DateOnly[];
}

export interface PlannedYear {
  startsOn: DateOnly;
  endsOn: DateOnly;
  quarters: PlannedQuarter[];
  /** Thursday of each Sunday's week, in calendar order. */
  thursdays: Array<{ date: DateOnly; ordinal: 1 | 2 | 3 | 4 }>;
}

/**
 * The whole year's calendar from its first Sunday.
 *
 * Generated rather than entered by hand: 56 Sundays and 56 Thursdays is too many to type without a
 * mistake, and a missing Sunday means a class simply cannot record that week.
 */
export function planSchoolYear(
  firstSunday: DateOnly,
  lessonCounts: readonly LessonCount[] = Array.from(
    { length: QUARTERS_PER_YEAR },
    () => DEFAULT_LESSONS_PER_QUARTER,
  ),
): PlannedYear {
  const quarters: PlannedQuarter[] = [];
  let startsOn = firstSunday;

  for (let index = 0; index < QUARTERS_PER_YEAR; index += 1) {
    const lessonCount = lessonCounts[index] ?? DEFAULT_LESSONS_PER_QUARTER;
    const weeks = lessonCount + 1;

    quarters.push({
      ordinal: (index + 1) as PlannedQuarter['ordinal'],
      label: `Quarter ${index + 1}`,
      startsOn,
      // Ends the Saturday before the next quarter opens, so no two quarters claim a date.
      endsOn: addDays(startsOn, weeks * 7 - 1),
      lessonCount,
      sundays: Array.from({ length: weeks }, (_, week) => addDays(startsOn, week * 7)),
    });

    // Each quarter starts where the previous ended, so a 12-lesson quarter shortens the year
    // rather than leaving a gap.
    startsOn = addDays(startsOn, weeks * 7);
  }

  const last = quarters[quarters.length - 1]!;

  return {
    startsOn: firstSunday,
    endsOn: last.endsOn,
    quarters,
    thursdays: quarters.flatMap((quarter) =>
      quarter.sundays.map((sunday) => ({
        date: prepDateForSunday(sunday),
        ordinal: quarter.ordinal,
      })),
    ),
  };
}
