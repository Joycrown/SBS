import { describe, expect, it } from 'vitest';
import {
  accumulateMinutes,
  presenceOutcome,
  silenceReason,
  spansFromEvents,
} from './presence';

const BASE = Date.parse('2026-09-10T18:00:00.000Z');

function at(minutesFromBase: number): Date {
  return new Date(BASE + minutesFromBase * 60_000);
}

const NOW = at(200);

describe('accumulateMinutes', () => {
  it('measures a single closed span', () => {
    expect(accumulateMinutes([{ joinedAt: at(0), leftAt: at(85) }], NOW)).toBe(85);
  });

  it('counts an open span up to now, so a live session shows progress', () => {
    expect(accumulateMinutes([{ joinedAt: at(0), leftAt: null }], at(30))).toBe(30);
  });

  it('sums across a reconnection rather than restarting', () => {
    const spans = [
      { joinedAt: at(0), leftAt: at(12) },
      { joinedAt: at(15), leftAt: at(25) },
    ];

    expect(accumulateMinutes(spans, NOW)).toBe(22);
  });

  it('ignores a leave stamped before its join', () => {
    expect(accumulateMinutes([{ joinedAt: at(30), leftAt: at(10) }], NOW)).toBe(0);
  });

  it('returns nothing for no spans', () => {
    expect(accumulateMinutes([], NOW)).toBe(0);
  });

  it('floors partial minutes', () => {
    const spans = [{ joinedAt: at(0), leftAt: new Date(BASE + 119_000) }];

    expect(accumulateMinutes(spans, NOW)).toBe(1);
  });
});

describe('spansFromEvents', () => {
  it('pairs a join with its leave', () => {
    const spans = spansFromEvents([
      { kind: 'joined', at: at(0) },
      { kind: 'left', at: at(40) },
    ]);

    expect(spans).toHaveLength(1);
    expect(spans[0]?.leftAt).toEqual(at(40));
  });

  it('orders events that arrive out of sequence', () => {
    const spans = spansFromEvents([
      { kind: 'left', at: at(40) },
      { kind: 'joined', at: at(0) },
    ]);

    expect(spans[0]?.joinedAt).toEqual(at(0));
    expect(spans[0]?.leftAt).toEqual(at(40));
  });

  it('does not duplicate a span when a join repeats before any leave', () => {
    const spans = spansFromEvents([
      { kind: 'joined', at: at(0) },
      { kind: 'joined', at: at(5) },
      { kind: 'left', at: at(30) },
    ]);

    expect(spans).toHaveLength(1);
    expect(spans[0]?.joinedAt).toEqual(at(0));
  });

  it('ignores a leave with no open span', () => {
    expect(spansFromEvents([{ kind: 'left', at: at(10) }])).toEqual([]);
  });

  it('leaves the final span open when a session is still running', () => {
    const spans = spansFromEvents([
      { kind: 'joined', at: at(0) },
      { kind: 'left', at: at(10) },
      { kind: 'joined', at: at(20) },
    ]);

    expect(spans).toHaveLength(2);
    expect(spans[1]?.leftAt).toBeNull();
  });
});

describe('presenceOutcome', () => {
  it('marks present at exactly the threshold', () => {
    const outcome = presenceOutcome(
      [
        { kind: 'joined', at: at(0) },
        { kind: 'left', at: at(20) },
      ],
      NOW,
    );

    expect(outcome).toEqual({ minutes: 20, isPresent: true });
  });

  it('marks absent one minute short', () => {
    const outcome = presenceOutcome(
      [
        { kind: 'joined', at: at(0) },
        { kind: 'left', at: at(19) },
      ],
      NOW,
    );

    expect(outcome).toEqual({ minutes: 19, isPresent: false });
  });

  it('reaches the threshold across two short visits', () => {
    const outcome = presenceOutcome(
      [
        { kind: 'joined', at: at(0) },
        { kind: 'left', at: at(11) },
        { kind: 'joined', at: at(20) },
        { kind: 'left', at: at(30) },
      ],
      NOW,
    );

    expect(outcome.minutes).toBe(21);
    expect(outcome.isPresent).toBe(true);
  });

  it('marks absent when nobody joined', () => {
    expect(presenceOutcome([], NOW)).toEqual({ minutes: 0, isPresent: false });
  });

  it('does not credit a whole session to a late joiner', () => {
    const outcome = presenceOutcome([{ kind: 'joined', at: at(190) }], NOW);

    expect(outcome.minutes).toBe(10);
    expect(outcome.isPresent).toBe(false);
  });
});

describe('silenceReason', () => {
  const MUTED = { isMuted: true };
  const LIVE = { isMuted: false };

  it('says nothing before the connection is up', () => {
    expect(silenceReason({ isConnected: false, isSelfMuted: true, others: [] })).toBeNull();
  });

  it('reports being alone when nobody else has joined', () => {
    expect(silenceReason({ isConnected: true, isSelfMuted: true, others: [] })).toBe('alone');
  });

  it('reports silence when everyone else is muted', () => {
    expect(silenceReason({ isConnected: true, isSelfMuted: true, others: [MUTED, MUTED] })).toBe(
      'all_muted',
    );
  });

  it('says nothing once one person has an open microphone', () => {
    expect(
      silenceReason({ isConnected: true, isSelfMuted: true, others: [MUTED, LIVE] }),
    ).toBeNull();
  });

  it('never warns the person carrying the room, who is the audio', () => {
    expect(silenceReason({ isConnected: true, isSelfMuted: false, others: [] })).toBeNull();
    expect(silenceReason({ isConnected: true, isSelfMuted: false, others: [MUTED] })).toBeNull();
  });
});
