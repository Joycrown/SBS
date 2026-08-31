import { describe, expect, it } from 'vitest';
import {
  APPROVAL_BLOCK_MESSAGE,
  approvalEligibility,
  GRANTS_PER_ADMIN_PER_WEEK,
  GRANT_BLOCK_MESSAGE,
  GRANT_CUTOFF_HOUR_LAGOS,
  daysUntilSession,
  grantEligibility,
  isPastGrantCutoff,
  REQUEST_BLOCK_MESSAGE,
  requestEligibility,
  type ApprovalContext,
  type GrantContext,
  type RequestContext,
} from './passRequest';

/** A worker with passes left, nothing asked for yet, before the cutoff. */
function ask(overrides: Partial<RequestContext & { remaining: number }> = {}): RequestContext {
  return {
    isAlwaysRemote: false,
    alreadyRequested: false,
    alreadyApproved: false,
    isCombinedSession: false,
    isPastCutoff: false,
    ...overrides,
  };
}

/** A pending request from a worker with none of their own left, before the cutoff. */
function approve(overrides: Partial<ApprovalContext> = {}): ApprovalContext {
  return {
    extrasByThisAdmin: 0,
    isDecided: false,
    workerRemaining: 0,
    isPastCutoff: false,
    ...overrides,
  };
}

/** An administrator with grants left, for a worker who has run out, before the cutoff. */
function grant(overrides: Partial<GrantContext> = {}): GrantContext {
  return {
    grantsByThisAdmin: 0,
    workerHasPass: false,
    workerRemaining: 0,
    isPastCutoff: false,
    ...overrides,
  };
}

describe('requestEligibility', () => {
  it('lets a worker with passes left ask', () => {
    expect(requestEligibility(ask())).toEqual({ canRequest: true, block: null });
  });

  it('still lets someone with none left ask, so they can be given an extra', () => {
    // Deliberately not a block: refusing here would leave a worker who has run out with no way to
    // raise the need at all, and the approval step is where an extra is decided.
    expect(requestEligibility(ask({ remaining: 0 })).canRequest).toBe(true);
  });

  it('refuses an always-remote worker, who never needs one', () => {
    expect(requestEligibility(ask({ isAlwaysRemote: true })).block).toBe('exempt');
  });

  it('refuses when the whole workforce is already online', () => {
    expect(requestEligibility(ask({ isCombinedSession: true })).block).toBe('combined_session');
  });

  it('refuses a second request for the same Thursday', () => {
    expect(requestEligibility(ask({ alreadyRequested: true })).block).toBe('already_requested');
    expect(requestEligibility(ask({ alreadyApproved: true })).block).toBe('already_approved');
  });

  it('refuses after the cutoff, since nobody could approve it', () => {
    expect(requestEligibility(ask({ isPastCutoff: true })).block).toBe('past_cutoff');
  });

  it('reports the most fundamental reason first', () => {
    expect(
      requestEligibility(
        ask({
          isAlwaysRemote: true,
          alreadyRequested: true,
          isCombinedSession: true,
          isPastCutoff: true,
        }),
      ).block,
    ).toBe('exempt');
  });

  it('has a message for every reason', () => {
    for (const block of [
      'exempt',
      'already_requested',
      'already_approved',
      'combined_session',
      'past_cutoff',
    ] as const) {
      expect(REQUEST_BLOCK_MESSAGE[block].length).toBeGreaterThan(0);
    }
  });
});

describe('approvalEligibility', () => {
  it('approves a request from someone with their own left, without touching the cap', () => {
    const result = approvalEligibility(approve({ workerRemaining: 3 }));

    expect(result.canApprove).toBe(true);
    expect(result.isExtra).toBe(false);
  });

  it('treats a request from someone with none left as an extra', () => {
    expect(approvalEligibility(approve({ workerRemaining: 0 })).isExtra).toBe(true);
  });

  it('caps extras per administrator, but not ordinary approvals', () => {
    // At the cap, an extra is refused...
    expect(
      approvalEligibility(
        approve({ workerRemaining: 0, extrasByThisAdmin: GRANTS_PER_ADMIN_PER_WEEK }),
      ).block,
    ).toBe('admin_limit');

    // ...while a pass the worker already owns still goes through. Rationing those would let an
    // administrator run out of approvals for Thursdays that were never theirs to withhold.
    expect(
      approvalEligibility(
        approve({ workerRemaining: 2, extrasByThisAdmin: GRANTS_PER_ADMIN_PER_WEEK }),
      ).canApprove,
    ).toBe(true);
  });

  it('refuses after the cutoff, before anything else', () => {
    expect(
      approvalEligibility(approve({ isPastCutoff: true, workerRemaining: 0, isDecided: true }))
        .block,
    ).toBe('past_cutoff');
  });

  it('refuses one already decided', () => {
    expect(approvalEligibility(approve({ isDecided: true })).block).toBe('already_decided');
  });

  it('has a message for every reason', () => {
    for (const block of ['past_cutoff', 'already_decided', 'admin_limit'] as const) {
      expect(APPROVAL_BLOCK_MESSAGE[block].length).toBeGreaterThan(0);
    }
  });
});

describe('grantEligibility', () => {
  it('lets an administrator open a Thursday for someone who has run out', () => {
    expect(grantEligibility(grant())).toEqual({ canGrant: true, block: null });
  });

  it('refuses after the cutoff, before anything else', () => {
    // Checked first: once the session is under way, nothing else about the worker matters.
    expect(
      grantEligibility(grant({ isPastCutoff: true, workerHasPass: true, workerRemaining: 5 })).block,
    ).toBe('past_cutoff');
  });

  it('refuses when they are already attending online', () => {
    expect(grantEligibility(grant({ workerHasPass: true })).block).toBe('already_has_pass');
  });

  it('refuses when they still have their own to use', () => {
    const result = grantEligibility(grant({ workerRemaining: 2 }));

    expect(result.block).toBe('own_passes_left');
    expect(GRANT_BLOCK_MESSAGE.own_passes_left).toMatch(/their own/);
  });

  it('caps each administrator at their own two', () => {
    expect(grantEligibility(grant({ grantsByThisAdmin: 1 })).canGrant).toBe(true);
    expect(
      grantEligibility(grant({ grantsByThisAdmin: GRANTS_PER_ADMIN_PER_WEEK })).block,
    ).toBe('admin_limit');
  });

  it('counts only this administrator, so another admin having spent theirs is irrelevant', () => {
    // The context carries no school-wide total by design: the cap is per person.
    expect(grantEligibility(grant({ grantsByThisAdmin: 0 })).canGrant).toBe(true);
  });
});

describe('isPastGrantCutoff', () => {
  /** A Date at a given Lagos wall-clock time. Lagos is UTC+1 and has no daylight saving. */
  function atLagos(date: string, hour: number): Date {
    return new Date(`${date}T${String(hour - 1).padStart(2, '0')}:30:00.000Z`);
  }

  it('is open earlier in the day', () => {
    expect(isPastGrantCutoff('2026-09-03', atLagos('2026-09-03', 9))).toBe(false);
    expect(isPastGrantCutoff('2026-09-03', atLagos('2026-09-03', 14))).toBe(false);
  });

  it('closes at the cutoff hour', () => {
    expect(isPastGrantCutoff('2026-09-03', atLagos('2026-09-03', GRANT_CUTOFF_HOUR_LAGOS))).toBe(
      true,
    );
    expect(isPastGrantCutoff('2026-09-03', atLagos('2026-09-03', 20))).toBe(true);
  });

  it('is open on any earlier day, whatever the hour', () => {
    expect(isPastGrantCutoff('2026-09-03', atLagos('2026-09-02', 23))).toBe(false);
  });

  it('is closed on any later day', () => {
    expect(isPastGrantCutoff('2026-09-03', atLagos('2026-09-04', 1))).toBe(true);
  });

  it('follows Lagos rather than UTC', () => {
    // 23:30 UTC on the 2nd is 00:30 Lagos on the 3rd: the session day has begun, and it is early,
    // so grants are still open. Judged in UTC this would read as the day before.
    expect(isPastGrantCutoff('2026-09-03', new Date('2026-09-02T23:30:00.000Z'))).toBe(false);

    // 22:30 UTC on the 3rd is 23:30 Lagos, well past the cutoff.
    expect(isPastGrantCutoff('2026-09-03', new Date('2026-09-03T22:30:00.000Z'))).toBe(true);
  });
});

describe('daysUntilSession', () => {
  it('counts whole days ahead', () => {
    expect(daysUntilSession('2026-09-03', '2026-09-01')).toBe(2);
    expect(daysUntilSession('2026-09-03', '2026-09-03')).toBe(0);
  });

  it('goes negative once the session has passed', () => {
    expect(daysUntilSession('2026-09-03', '2026-09-05')).toBe(-2);
  });
});
