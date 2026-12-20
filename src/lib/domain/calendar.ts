import type { DateOnly } from '@/lib/data/types';

const MS_PER_DAY = 86_400_000;

export function toDateOnly(date: Date): DateOnly {
  const iso = date.toISOString();
  return iso.slice(0, 10);
}

export function parseDateOnly(value: DateOnly): Date {
  // Named here rather than left to surface as a RangeError from toISOString several calls later,
  // which says only "Invalid time value" and nothing about where the bad date came from.
  if (!isDateOnly(value)) {
    throw new Error(`"${value}" is not a calendar date in YYYY-MM-DD form.`);
  }

  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Whether a string is a usable calendar date, for guarding input before it reaches the helpers.
 *
 * Checks that the date survives a round trip, because Date rolls impossible days forward rather
 * than rejecting them: `2026-02-30` parses happily as 2 March, which would silently start a school
 * year on the wrong day.
 */
export function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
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

/** `2027-07-15` as `Thursday`. Pinned to UTC for the same reason as `formatDate`. */
export function weekdayName(value: DateOnly): string {
  return parseDateOnly(value).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
}

/** Thursday of the week containing the given Sunday, three days earlier. */
export function prepDateForSunday(sunday: DateOnly): DateOnly {
  return addDays(sunday, -3);
}

/**
 * `2027-07-11` as `11 July 2027`. Every date we store is a plain calendar day, so formatting is
 * pinned to UTC — reading it in local time would shift it a day for anyone west of Greenwich.
 */
export function formatDate(value: DateOnly): string {
  return parseDateOnly(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** `2027-07-11` as `Sun 11 Jul 2027`, for dense lists where the weekday earns its space. */
export function formatDateShort(value: DateOnly): string {
  // en-GB separates the weekday with a comma, which reads as clutter at this length.
  return parseDateOnly(value)
    .toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .replace(',', '');
}
