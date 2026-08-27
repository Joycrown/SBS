import type { DateOnly } from '@/lib/data/types';
import { addDays, nextSunday, quarterSundays } from './calendar';

export interface QuarterPlanInput {
  ordinal: 1 | 2 | 3 | 4;
  label: string;
  lessonCount: 12 | 13;
}

export interface QuarterPreview extends QuarterPlanInput {
  startsOn: DateOnly;
  endsOn: DateOnly;
  sundays: DateOnly[];
  /** Lessons plus the closing revision Sunday. */
  weeks: number;
}

export interface YearPreview {
  startsOn: DateOnly;
  endsOn: DateOnly;
  quarters: QuarterPreview[];
  totalSundays: number;
}

export const DEFAULT_QUARTERS: readonly QuarterPlanInput[] = [
  { ordinal: 1, label: 'First Quarter', lessonCount: 13 },
  { ordinal: 2, label: 'Second Quarter', lessonCount: 12 },
  { ordinal: 3, label: 'Third Quarter', lessonCount: 13 },
  { ordinal: 4, label: 'Fourth Quarter', lessonCount: 12 },
];

/**
 * Lays the four quarters end to end from the first Sunday on or after the start date. Each quarter
 * runs its lessons plus one revision Sunday, so a year totals 52 to 56 Sundays.
 */
export function previewSchoolYear(
  startsOn: DateOnly,
  quarters: readonly QuarterPlanInput[] = DEFAULT_QUARTERS,
): YearPreview {
  let cursor = nextSunday(startsOn);
  const previews: QuarterPreview[] = [];

  for (const quarter of quarters) {
    const sundays = quarterSundays(cursor, quarter.lessonCount);
    const first = sundays[0] ?? cursor;
    const last = sundays[sundays.length - 1] ?? cursor;

    previews.push({
      ...quarter,
      startsOn: first,
      endsOn: last,
      sundays,
      weeks: sundays.length,
    });

    cursor = addDays(last, 7);
  }

  const totalSundays = previews.reduce((sum, quarter) => sum + quarter.weeks, 0);
  const firstQuarter = previews[0];
  const lastQuarter = previews[previews.length - 1];

  return {
    startsOn: firstQuarter?.startsOn ?? nextSunday(startsOn),
    endsOn: lastQuarter?.endsOn ?? nextSunday(startsOn),
    quarters: previews,
    totalSundays,
  };
}

export type ActivationBlock = 'another_active' | 'no_quarters' | 'bad_allowance';

export interface ActivationCheck {
  canActivate: boolean;
  block: ActivationBlock | null;
}

export function canActivateYear(input: {
  hasActiveYear: boolean;
  quarterCount: number;
  freeThursdayAllowance: number;
  weeklyGrantAllowance: number;
}): ActivationCheck {
  // DECISIONS.md: exactly one active year, never two overlapping.
  if (input.hasActiveYear) return { canActivate: false, block: 'another_active' };
  if (input.quarterCount !== 4) return { canActivate: false, block: 'no_quarters' };
  if (input.freeThursdayAllowance < 0 || input.weeklyGrantAllowance < 0) {
    return { canActivate: false, block: 'bad_allowance' };
  }

  return { canActivate: true, block: null };
}

export const ACTIVATION_MESSAGE: Record<ActivationBlock, string> = {
  another_active:
    'Another school year is still active. Close it before activating this one — two years cannot overlap.',
  no_quarters: 'A school year needs exactly four quarters before it can be activated.',
  bad_allowance: 'Allowances cannot be negative.',
};
