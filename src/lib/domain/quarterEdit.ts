import type { DateOnly } from '@/lib/data/types';
import { addDays, isDateOnly, isSunday } from './calendar';
import type { LessonCount } from './schoolYearPlan';

/**
 * Changing how many lessons a quarter holds, on a year that is already running.
 *
 * A quarter's length decides where the next one starts, so altering one shifts every quarter after
 * it. That is fine for weeks nobody has recorded and unacceptable for weeks they have: a Sunday
 * carrying a register cannot be moved without either stranding those marks on a date the class no
 * longer meets, or silently reassigning them to a different week.
 */

export type QuarterEditBlock = 'has_records' | 'already_ended' | 'unchanged';

export interface QuarterEditable {
  canEdit: boolean;
  block: QuarterEditBlock | null;
}

export interface QuarterEditContext {
  /** Register entries or offerings against any Sunday in this quarter. */
  recordedSessions: number;
  endsOn: DateOnly;
  today: DateOnly;
}

export function quarterEditable(context: QuarterEditContext): QuarterEditable {
  // Records first: a finished quarter with nothing in it is still safe to reshape, and one with
  // marks is not, whatever the calendar says.
  if (context.recordedSessions > 0) return { canEdit: false, block: 'has_records' };
  if (context.endsOn < context.today) return { canEdit: false, block: 'already_ended' };

  return { canEdit: true, block: null };
}

export const QUARTER_EDIT_BLOCK_MESSAGE: Record<QuarterEditBlock, string> = {
  has_records:
    'Sundays in this quarter already carry marks or an offering, so its length is fixed. Moving them would leave those records on a date the class no longer meets.',
  already_ended: 'This quarter has ended.',
  unchanged: 'No change to save.',
};

export interface QuarterShape {
  ordinal: 1 | 2 | 3 | 4;
  lessonCount: LessonCount;
}

export interface RecalculatedQuarter {
  ordinal: 1 | 2 | 3 | 4;
  lessonCount: LessonCount;
  startsOn: DateOnly;
  endsOn: DateOnly;
  /** Sundays for the quarter, lessons plus a closing revision Sunday. */
  sundays: DateOnly[];
  /** True when this quarter's dates differ from what is stored, so only these are rewritten. */
  moved: boolean;
}

export interface RecalculateInput {
  /** Where the year begins; never changed by a lesson-count edit. */
  firstSunday: DateOnly;
  /** Current quarters in order, with the edited counts applied. */
  quarters: ReadonlyArray<QuarterShape & { startsOn: DateOnly }>;
}

/**
 * Lays the quarters out again from the year's first Sunday.
 *
 * Each quarter begins where the previous ended, so a count that shrinks pulls everything after it
 * earlier. `moved` marks which ones actually shifted, so an unchanged quarter's Sundays are left
 * alone rather than deleted and recreated with new ids.
 */
export function recalculateQuarters(input: RecalculateInput): RecalculatedQuarter[] {
  const result: RecalculatedQuarter[] = [];
  let cursor = input.firstSunday;

  for (const quarter of input.quarters) {
    const weeks = quarter.lessonCount + 1;
    const startsOn = cursor;
    const endsOn = addDays(startsOn, weeks * 7 - 1);

    result.push({
      ordinal: quarter.ordinal,
      lessonCount: quarter.lessonCount,
      startsOn,
      endsOn,
      sundays: Array.from({ length: weeks }, (_, week) => addDays(startsOn, week * 7)),
      moved: startsOn !== quarter.startsOn,
    });

    cursor = addDays(startsOn, weeks * 7);
  }

  return result;
}

/** The year ends when its last quarter does. */
export function yearEndFrom(quarters: readonly RecalculatedQuarter[]): DateOnly | null {
  return quarters[quarters.length - 1]?.endsOn ?? null;
}

export interface StartDateEdit {
  /** What the field currently holds, which may be empty or half-typed. */
  entered: string;
  /** The date the year is saved with. */
  saved: DateOnly;
}

export interface StartDateVerdict {
  /** Differs from the saved date, including while it is empty or being typed. */
  changed: boolean;
  /** Refusal to show beside the field, or null while it is untouched or valid. */
  error: string | null;
  /**
   * Changed to a date the year could actually move to.
   *
   * Distinct from `changed`, which is true the moment someone clears the field: "" differs from
   * the saved date. Anything that formats the new value or plans the calendar around it must use
   * this, or it works on a date that does not exist.
   */
  usable: boolean;
}

/**
 * Whether an edited first Sunday can be saved, and what to say if not.
 *
 * A year runs Sunday to Sunday, so any other weekday would put every lesson on the wrong day.
 */
export function judgeStartDate({ entered, saved }: StartDateEdit): StartDateVerdict {
  const changed = entered !== saved;

  // An empty field is on its way somewhere, not yet wrong: saying so as it is cleared would scold
  // someone mid-edit.
  const error = !changed || entered === ''
    ? null
    : !isDateOnly(entered)
      ? 'Choose a valid date.'
      : !isSunday(entered)
        ? 'The year has to begin on a Sunday.'
        : null;

  return { changed, error, usable: changed && error === null && isDateOnly(entered) };
}
