import type { PrepAttendance, PrepSession } from '@/lib/data/types';

/** Minutes a remote worker must accumulate before being marked present. */
export const MIN_PRESENCE_MINUTES = 20;

/**
 * When Thursday's class runs, in Lagos, as `HH:MM`. Put on the calendar entry the link email
 * offers, so a worker's reminder goes off before the class rather than at some guessed hour.
 */
export const PREP_CLASS_STARTS = '18:00';
export const PREP_CLASS_ENDS = '19:30';

/**
 * Every absence states its cause, so a worker never sees an unexplained mark. Shared by the
 * worker's own attendance screen and the Super Admin's workforce record.
 *
 * The cause is given without the threshold behind it. A worker needs to know why a session did not
 * count; quoting the minutes required turns a record of what happened into a target to hit.
 */
export function describePrepRecord(
  session: PrepSession,
  record: PrepAttendance | null,
): string {
  if (record === null) return 'No record for this session';

  if (record.status === 'absent') {
    if (record.source === 'auto_absent') return 'Automatic absence — no online Thursdays left';
    if (record.minutesPresent > 0) return 'Left the room early';
    return 'Marked absent on site';
  }

  if (session.mode === 'combined') return 'Whole workforce online';
  if (record.source === 'self_checkin') return 'Online as an always-remote worker';
  if (record.freeThursdayUsed) return `Online · ${record.minutesPresent} min`;
  if (record.source === 'webhook') return `Online · ${record.minutesPresent} min`;
  return 'Attended in person';
}

export type SessionLiveState = 'not_started' | 'live' | 'ended';

/**
 * Whether the class is under way.
 *
 * A Super Admin opens the session, so an empty room before that is a room nobody has started rather
 * than a class nobody attended. Workers can still join early and wait — their minutes count from
 * when they arrive either way — but the screen tells them which it is.
 */
export function sessionLiveState(session: PrepSession): SessionLiveState {
  if (session.startedAt === null) return 'not_started';
  return session.endedAt === null ? 'live' : 'ended';
}

/** Self check-in and webhook records are authoritative and must not be overwritten by hand. */
export function isManuallyMarkable(record: PrepAttendance | null | undefined): boolean {
  if (record === null || record === undefined) return true;
  return record.source === 'manual' || record.source === 'auto_absent';
}
