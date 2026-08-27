import { MIN_PRESENCE_MINUTES } from './prep';

export interface PresenceSpan {
  joinedAt: Date;
  leftAt: Date | null;
}

export type SilenceReason = 'alone' | 'all_muted';

/**
 * Whether a listener should be told no audio can reach them, and why.
 *
 * Keyed on open microphones rather than active speech: speech is intermittent, so a teacher pausing
 * between sentences would flicker a warning on and off. An unmuted participant is the honest signal
 * that the lesson can be heard at all.
 *
 * Silent for anyone who is themselves unmuted — they are the source of the audio, and warning them
 * that none is arriving would be both wrong and alarming.
 */
export function silenceReason(input: {
  isConnected: boolean;
  isSelfMuted: boolean;
  others: ReadonlyArray<{ isMuted: boolean }>;
}): SilenceReason | null {
  if (!input.isConnected || !input.isSelfMuted) return null;
  if (input.others.length === 0) return 'alone';

  return input.others.every((participant) => participant.isMuted) ? 'all_muted' : null;
}

/**
 * Accumulates minutes across every join and leave in a session, so a worker who drops and
 * reconnects keeps the time already earned. DECISIONS.md sets the threshold at 20 minutes
 * cumulative, and this is computed from webhook events rather than the browser so it cannot be
 * manipulated by a participant.
 */
export function accumulateMinutes(spans: readonly PresenceSpan[], now: Date): number {
  let total = 0;

  for (const span of spans) {
    const end = span.leftAt ?? now;
    const ms = end.getTime() - span.joinedAt.getTime();

    // A leave stamped before its join is a clock skew artefact, not negative attendance.
    if (ms > 0) total += ms;
  }

  return Math.floor(total / 60_000);
}

export function meetsThreshold(minutes: number): boolean {
  return minutes >= MIN_PRESENCE_MINUTES;
}

/**
 * Folds an ordered event stream into spans. A second join without an intervening leave continues
 * the open span rather than starting a duplicate, which happens when a client reconnects before
 * the server has noticed the drop.
 */
export function spansFromEvents(
  events: ReadonlyArray<{ kind: 'joined' | 'left'; at: Date }>,
): PresenceSpan[] {
  const ordered = [...events].sort((a, b) => a.at.getTime() - b.at.getTime());
  const spans: PresenceSpan[] = [];

  for (const event of ordered) {
    const open = spans.find((span) => span.leftAt === null);

    if (event.kind === 'joined') {
      if (open === undefined) spans.push({ joinedAt: event.at, leftAt: null });
      continue;
    }

    // A leave with no open span is an orphan: the join was never recorded, so there is nothing
    // to close and inventing a span would credit time that was never observed.
    if (open !== undefined) open.leftAt = event.at;
  }

  return spans;
}

export interface PresenceOutcome {
  minutes: number;
  isPresent: boolean;
}

export function presenceOutcome(
  events: ReadonlyArray<{ kind: 'joined' | 'left'; at: Date }>,
  now: Date,
): PresenceOutcome {
  const minutes = accumulateMinutes(spansFromEvents(events), now);
  return { minutes, isPresent: meetsThreshold(minutes) };
}
