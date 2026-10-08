import type { AttendanceStatus, DateOnly } from '@/lib/data/types';

/** How many consecutive Sundays a letter speaks to. Beyond four, the tone stops escalating. */
export type AbsenceStage = 1 | 2 | 3 | 4 | 5;

/**
 * Absences in one quarter beyond which a student is worth following up. A quarter is 13 or 14
 * Sundays, so this is roughly a third of it missed — enough to be a pattern rather than a bad month.
 *
 * Unlike the pastoral ladder this counts absences anywhere in the quarter, not consecutively: a
 * student missing every other week never triggers a letter but has still missed a great deal.
 */
export const ABSENCE_CONCERN_THRESHOLD = 5;

/** Whether a quarter's absence count warrants appearing on the follow-up report. */
export function isFrequentlyAbsent(absences: number): boolean {
  return absences > ABSENCE_CONCERN_THRESHOLD;
}

/** A Sunday on a student's record, most recent first. */
export interface SundayRecord {
  sessionDate: DateOnly;
  /** Null when nobody marked the register that week. */
  attendance: AttendanceStatus | null;
}

/**
 * Consecutive Sundays missed, counting back from the most recent.
 *
 * An unmarked Sunday breaks nothing and counts for nothing: the register simply was not taken, and
 * treating that as an absence would write to someone that they were missed when they may well have
 * been there. `late` counts as attending — they came.
 */
export function consecutiveAbsences(records: readonly SundayRecord[]): number {
  let run = 0;

  for (const record of records) {
    if (record.attendance === null) continue;
    if (record.attendance !== 'absent') break;
    run += 1;
  }

  return run;
}

/**
 * Which letter a run of absences earns, or null for none.
 *
 * Nothing on the first Sunday missed — an SMS covers that, and a letter for one ordinary absence
 * reads as surveillance. From five onward the fifth letter repeats monthly rather than weekly, so
 * that a person who has drifted away is not written to every single week.
 */
export function letterStage(run: number, weeksSinceLastLetter: number): AbsenceStage | null {
  if (run < 2) return null;
  if (run === 2) return 2;
  if (run === 3) return 3;
  if (run === 4) return 4;

  // Four weeks between letters once the run is long: monthly, not weekly.
  return weeksSinceLastLetter >= 4 ? 5 : null;
}

/** Whether the first-absence SMS is the right contact this week. */
export function isSmsWeek(run: number): boolean {
  return run === 1;
}

/** A worker's first missed Thursday or Sunday, or one of several in a row. */
export type WorkforceAbsenceMoment = 'first' | 'repeated';

/** Gap after which a worker who is still away may be written to again. */
const WORKFORCE_LETTER_GAP_WEEKS = 4;

/**
 * Which workforce letter a run of missed Thursdays or Sundays earns, or null for none.
 *
 * Fewer letters than a student gets, and further apart. A worker is a colleague in the work, and a
 * weekly letter about their attendance would read as management rather than care. So: a word after
 * the first miss, unless one went within the month; the second letter on the third miss in a row;
 * beyond that, monthly.
 *
 * Unlike the students' ladder, a single miss does earn a letter — there is no SMS for the workforce,
 * and a class that went without its teacher is worth a pastor asking after them.
 *
 * `weeksSinceLastLetter` counts only letters about the same day, so a Sunday letter never holds
 * back a Thursday one.
 */
export function workforceLetterMoment(
  run: number,
  weeksSinceLastLetter: number,
): WorkforceAbsenceMoment | null {
  const isDue = weeksSinceLastLetter >= WORKFORCE_LETTER_GAP_WEEKS;

  if (run === 1) return isDue ? 'first' : null;
  if (run === 3) return 'repeated';
  if (run > 3) return isDue ? 'repeated' : null;
  return null;
}
