import type { DateOnly } from '@/lib/data/types';
import { parseDateOnly } from './calendar';
import type { ChurchTime } from './clock';

/**
 * What an administrator can mark today.
 *
 * Attendance is a register kept on the day, so the screen offers Thursday's prep on a Thursday and
 * Sunday's teaching on a Sunday, and nothing on the days between. Marking a session that has not
 * happened would be a guess, and marking one long past is what the audit log is for.
 */

export type MarkableKind = 'prep' | 'sunday';

export interface MarkableToday {
  kind: MarkableKind | null;
  /** The date being marked, which is today whenever anything is markable. */
  on: DateOnly | null;
}

const THURSDAY = 4;
const SUNDAY = 0;

export function markableToday(today: DateOnly): MarkableToday {
  const day = parseDateOnly(today).getUTCDay();

  if (day === THURSDAY) return { kind: 'prep', on: today };
  if (day === SUNDAY) return { kind: 'sunday', on: today };
  return { kind: null, on: null };
}

export const MARKABLE_LABEL: Record<MarkableKind, string> = {
  prep: 'Thursday prep',
  sunday: 'Sunday teaching',
};

/** The next day something can be marked, so an idle screen says what to expect. */
export function nextMarkableDay(today: DateOnly): { kind: MarkableKind; on: DateOnly } {
  const day = parseDateOnly(today).getUTCDay();

  // Days until each, counting today as 0 only when it is already that day.
  const untilThursday = (THURSDAY - day + 7) % 7;
  const untilSunday = (SUNDAY - day + 7) % 7;

  const kind: MarkableKind = untilThursday <= untilSunday ? 'prep' : 'sunday';
  const ahead = kind === 'prep' ? untilThursday : untilSunday;

  return {
    kind,
    on: new Date(parseDateOnly(today).getTime() + ahead * 86_400_000).toISOString().slice(0, 10),
  };
}

/**
 * When hand-marking Thursday prep closes, in Lagos. A Super Admin has until midnight, to settle
 * anything left over.
 *
 * The database holds the same times in `prep_marking_open` (migration 0029), so a page left open
 * past 7:30pm is refused there too, rather than only greyed out here.
 */
export const PREP_MARKING_CLOSES = '19:30';
export const PREP_MARKING_CLOSES_LABEL = '7:30pm';

/**
 * Whether Thursday prep can still be marked by hand at this moment.
 *
 * Compared as `HH:MM` strings, which order the same way as the times they spell. Only on the day
 * itself: a page left open past midnight closes rather than marking the wrong Thursday.
 */
export function prepMarkingOpen(now: ChurchTime, on: DateOnly, isSuperAdmin: boolean): boolean {
  if (now.date !== on) return false;
  return isSuperAdmin || now.time < PREP_MARKING_CLOSES;
}

export const PREP_MARKING_CLOSED_MESSAGE = `Prep marking closed at ${PREP_MARKING_CLOSES_LABEL}. A Super Admin can still mark until midnight.`;

/**
 * Why a worker cannot be marked for prep by hand.
 *
 * Presence for anyone attending online is measured from the room's own events, and a hand-entry
 * would override a measurement with an assumption. The prep register on this screen is for the
 * people in the room on site.
 */
export type PrepMarkBlock = 'always_remote' | 'attending_online' | 'recorded_by_room' | 'closed';

export interface PrepMarkable {
  canMark: boolean;
  block: PrepMarkBlock | null;
}

export interface PrepMarkContext {
  isAlwaysRemote: boolean;
  /** They took one of their own online Thursdays, or an administrator opened one for them. */
  isAttendingOnline: boolean;
  /** An existing record whose source is the room rather than a person. */
  recordedByRoom: boolean;
  /** Past the time hand-marking closes for this person (`prepMarkingOpen`). */
  isClosed?: boolean;
}

export function prepMarkable(context: PrepMarkContext): PrepMarkable {
  if (context.isAlwaysRemote) return { canMark: false, block: 'always_remote' };
  if (context.isAttendingOnline) return { canMark: false, block: 'attending_online' };
  if (context.recordedByRoom) return { canMark: false, block: 'recorded_by_room' };
  // Last, so someone the room records still reads as such rather than as merely late to mark.
  if (context.isClosed === true) return { canMark: false, block: 'closed' };

  return { canMark: true, block: null };
}

export const PREP_MARK_BLOCK_MESSAGE: Record<PrepMarkBlock, string> = {
  always_remote: 'Attends online every week — the prep room records their minutes.',
  attending_online: 'Attending online this Thursday — the prep room records their minutes.',
  recorded_by_room: 'Already recorded from the prep room and cannot be changed by hand.',
  closed: PREP_MARKING_CLOSED_MESSAGE,
};
