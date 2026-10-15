import { isOpenMarking } from '@/lib/config/marking';
import type { DateOnly } from '@/lib/data/types';
import type { ChurchTime } from './clock';

export type SessionAccess = 'editable' | 'closed' | 'future';

/**
 * When the class workforce stops being able to mark a Sunday, as `HH:MM` on the church's clock.
 *
 * The database closes at the same minute (`session_is_open`, 0023_open_marking.sql). Change both
 * together: a screen open longer than the database would offer marks it then refuses.
 */
export const REGISTER_CLOSES_AT = '10:15';
/** The closing time as people say it. */
export const REGISTER_CLOSES_LABEL = '10:15am';

/**
 * Whether this deployment has open marking on: every Sunday editable, at any time. Never true in
 * production. Read once, since the deployment's setting cannot change while a page is open.
 */
export const OPEN_MARKING: boolean = isOpenMarking();

/**
 * DECISIONS.md: class workforce may record a Sunday on the day itself, until 10:15am, after which it
 * is read-only for them. Super Admin edits any session at any time from the student profile.
 *
 * `openMarking` lifts the rule on testing deployments. Pass `false` to ask about the real Sunday
 * instead — whether its morning is over — which is what wording about the day should follow.
 */
export function sessionAccess(
  sessionDate: DateOnly,
  now: ChurchTime,
  openMarking: boolean = OPEN_MARKING,
): SessionAccess {
  if (openMarking) return 'editable';
  if (sessionDate > now.date) return 'future';
  return sessionDate === now.date && now.time < REGISTER_CLOSES_AT ? 'editable' : 'closed';
}

export function isEditable(
  sessionDate: DateOnly,
  now: ChurchTime,
  openMarking: boolean = OPEN_MARKING,
): boolean {
  return sessionAccess(sessionDate, now, openMarking) === 'editable';
}

/**
 * Whole minutes until marking closes, or 0 once it has or when the Sunday is not today. Always the
 * real window: open marking has no closing time to count down to.
 */
export function minutesRemaining(sessionDate: DateOnly, now: ChurchTime): number {
  if (!isEditable(sessionDate, now, false)) return 0;
  return toMinutes(REGISTER_CLOSES_AT) - toMinutes(now.time);
}

/** `125` as "2 hours 5 minutes", for saying how long is left without a clock face. */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const parts = [
    hours > 0 ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : null,
    minutes > 0 || hours === 0 ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : null,
  ];

  return parts.filter((part) => part !== null).join(' ');
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** Said wherever the countdown to 10:15 would otherwise be, so testers know the rule is lifted. */
export const OPEN_MARKING_MESSAGE = `Open marking is on here, so any Sunday can be marked at any time. In production a register closes at ${REGISTER_CLOSES_LABEL} on its Sunday.`;

export const ACCESS_MESSAGE: Record<Exclude<SessionAccess, 'editable'>, string> = {
  closed: `Marking for this Sunday closed at ${REGISTER_CLOSES_LABEL}, so it is now read-only. Ask the Super Admin to make a change.`,
  future: `This Sunday has not happened yet. A register can only be marked on the Sunday itself, until ${REGISTER_CLOSES_LABEL}.`,
};
