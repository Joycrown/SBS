import type { DateOnly } from '@/lib/data/types';
import { addDays } from './calendar';

export type SessionAccess = 'editable' | 'closed' | 'future';

export const EDIT_WINDOW_DAYS = 7;

/**
 * DECISIONS.md: class workforce may record a Sunday from that day until the next one, then it
 * becomes read-only for them. Super Admin edits any session at any time from the student profile.
 */
export function sessionAccess(sessionDate: DateOnly, today: DateOnly): SessionAccess {
  if (sessionDate > today) return 'future';
  return today < addDays(sessionDate, EDIT_WINDOW_DAYS) ? 'editable' : 'closed';
}

export function isEditable(sessionDate: DateOnly, today: DateOnly): boolean {
  return sessionAccess(sessionDate, today) === 'editable';
}

/** Days left in the window, or 0 once it has closed. */
export function daysRemaining(sessionDate: DateOnly, today: DateOnly): number {
  if (sessionAccess(sessionDate, today) !== 'editable') return 0;

  const closesOn = addDays(sessionDate, EDIT_WINDOW_DAYS);
  const diff = Date.parse(`${closesOn}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`);

  return Math.max(0, Math.round(diff / 86_400_000));
}

export function closesOn(sessionDate: DateOnly): DateOnly {
  return addDays(sessionDate, EDIT_WINDOW_DAYS);
}

export const ACCESS_MESSAGE: Record<Exclude<SessionAccess, 'editable'>, string> = {
  closed:
    'The seven-day window for this Sunday has passed, so it is now read-only. Ask the Super Admin to make a change.',
  future:
    'This Sunday has not happened yet. You can only record the register for the Sunday you are currently on.',
};
