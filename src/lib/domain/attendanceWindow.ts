import type { DateOnly } from '@/lib/data/types';
import { parseDateOnly } from './calendar';
import type { ChurchTime } from './clock';

/**
 * What an administrator can mark on a given day.
 *
 * Attendance is a register kept on the day, so the screen offers Thursday's prep on a Thursday and
 * Sunday's teaching on a Sunday, and nothing on the days between. Marking a session that has not
 * happened would be a guess. An earlier day is a Super Admin's to correct, chosen on the Workforce
 * attendance screen; `markableToday` reads any date, so it serves that too.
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
 * When an attendance admin's hand-marking of Thursday prep closes, in Lagos.
 *
 * A Super Admin has no closing time: they can mark or correct any Thursday from the day itself on,
 * for the evening the room missed someone or a mark found wrong a week later.
 *
 * The database holds the same rule in `prep_marking_open` (migrations 0029 and 0031), so a page
 * left open past 7:30pm is refused there too, rather than only greyed out here.
 */
export const PREP_MARKING_CLOSES = '19:30';
export const PREP_MARKING_CLOSES_LABEL = '7:30pm';

/**
 * Whether Thursday prep can be marked by hand at this moment.
 *
 * Compared as `HH:MM` strings and `YYYY-MM-DD` dates, which order the same way as what they spell.
 * Never before the Thursday: marking a class that has not happened is a guess.
 */
export function prepMarkingOpen(now: ChurchTime, on: DateOnly, isSuperAdmin: boolean): boolean {
  if (isSuperAdmin) return now.date >= on;
  return now.date === on && now.time < PREP_MARKING_CLOSES;
}

export const PREP_MARKING_CLOSED_MESSAGE = `Prep marking closed at ${PREP_MARKING_CLOSES_LABEL}. A Super Admin can still mark or correct it from Workforce attendance.`;

/**
 * Why a worker cannot be marked for prep by hand. Only the clock stops it now.
 *
 * Workers attending online used to be refused outright, since the prep room measures their
 * presence. But the room can fail — a "left the room" event that never arrives leaves someone
 * absent at 0 minutes — and there was then no way to put it right. They can now be marked by hand
 * like anyone else, and a hand mark is final: the room does not overwrite it afterwards.
 */
export type PrepMarkBlock = 'closed';

/** Why the prep room, rather than a person, normally records this worker this Thursday. */
export type PrepOnlineReason = 'always_remote' | 'attending_online' | 'combined';

export interface PrepMarkable {
  canMark: boolean;
  block: PrepMarkBlock | null;
  /**
   * Set for anyone the room records. They can be marked one at a time, but are left out of marking
   * everyone at once: a bulk "present" would replace the room's measurement with an assumption.
   */
  online: PrepOnlineReason | null;
}

export interface PrepMarkContext {
  isAlwaysRemote: boolean;
  /** They took one of their own online Thursdays, or an administrator opened one for them. */
  isAttendingOnline: boolean;
  /** The whole workforce meets online this Thursday. */
  isCombined?: boolean;
  /** Past the time hand-marking closes for this person (`prepMarkingOpen`). */
  isClosed?: boolean;
}

export function prepMarkable(context: PrepMarkContext): PrepMarkable {
  const online: PrepOnlineReason | null = context.isAlwaysRemote
    ? 'always_remote'
    : context.isCombined === true
      ? 'combined'
      : context.isAttendingOnline
        ? 'attending_online'
        : null;

  if (context.isClosed === true) return { canMark: false, block: 'closed', online };
  return { canMark: true, block: null, online };
}

export const PREP_MARK_BLOCK_MESSAGE: Record<PrepMarkBlock, string> = {
  closed: PREP_MARKING_CLOSED_MESSAGE,
};

/** Said beside anyone the room records, so a hand mark is made knowing it is the fallback. */
export const PREP_ONLINE_NOTE: Record<PrepOnlineReason, string> = {
  always_remote:
    'Attends online every week. The prep room records them; mark by hand only if it missed them.',
  attending_online:
    'Attending online this Thursday. The prep room records them; mark by hand only if it missed them.',
  combined:
    'The whole workforce is online this Thursday. The prep room records them; mark by hand only if it missed them.',
};
