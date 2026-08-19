import type { DateOnly } from '@/lib/data/types';

const MS_PER_DAY = 86_400_000;

export function toDateOnly(date: Date): DateOnly {
  const iso = date.toISOString();
  return iso.slice(0, 10);
}

export function parseDateOnly(value: DateOnly): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function addDays(value: DateOnly, days: number): DateOnly {
  return toDateOnly(new Date(parseDateOnly(value).getTime() + days * MS_PER_DAY));
}

/** The given date if it is already a Sunday, otherwise the next one. */
export function nextSunday(value: DateOnly): DateOnly {
  const day = parseDateOnly(value).getUTCDay();
  return day === 0 ? value : addDays(value, 7 - day);
}

/**
 * Sundays for a quarter: one per lesson plus a closing revision Sunday.
 * DECISIONS.md: 12 or 13 lessons yields 13 or 14 weeks.
 */
export function quarterSundays(startsOn: DateOnly, lessonCount: number): DateOnly[] {
  const first = nextSunday(startsOn);
  const weeks = lessonCount + 1;

  return Array.from({ length: weeks }, (_, index) => addDays(first, index * 7));
}

export function isSunday(value: DateOnly): boolean {
  return parseDateOnly(value).getUTCDay() === 0;
}

/** Thursday of the week containing the given Sunday, three days earlier. */
export function prepDateForSunday(sunday: DateOnly): DateOnly {
  return addDays(sunday, -3);
}
