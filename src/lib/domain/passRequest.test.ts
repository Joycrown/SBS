import { describe, expect, it } from 'vitest';
import {
  CLAIM_BLOCK_MESSAGE,
  GRANTS_PER_ADMIN_PER_WEEK,
  GRANT_BLOCK_MESSAGE,
  GRANT_CUTOFF_HOUR_LAGOS,
  claimEligibility,
  daysUntilSession,
  grantEligibility,
  isPastGrantCutoff,
  type ClaimContext,
  type GrantContext,
} from './passRequest';

/** A worker with passes left, nothing claimed, on an ordinary Thursday. */
function claim(overrides: Partial<ClaimContext> = {}): ClaimContext {
  return {
    isAlwaysRemote: false,
    remaining: 3,
    alreadyClaimed: false,
    isCombinedSession: false,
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

describe('claimEligibility', () => {
  it('lets a worker take one of their own without approval', () => {
    expect(claimEligibility(claim())).toEqual({ canClaim: true, block: null });
  });

  it('has no deadline: the day of the session is still fine', () => {
    // Nothing in the context is a date, which is the point — there is nothing to approve, so there
    // is nothing to close.
    expect(claimEligibility(claim({ remaining: 1 })).canClaim).toBe(true);
  });

  it('refuses an always-remote worker, who never spends one', () => {
    expect(claimEligibility(claim({ isAlwaysRemote: true })).block).toBe('exempt');
  });

  it('refuses when the whole workforce is already online', () => {
    expect(claimEligibility(claim({ isCombinedSession: true })).block).toBe('combined_session');
  });

  it('refuses a second claim for the same Thursday', () => {
    expect(claimEligibility(claim({ alreadyClaimed: true })).block).toBe('already_claimed');
  });

  it('refuses once they are spent, and points at the administrator', () => {
    const result = claimEligibility(claim({ remaining: 0 }));

    expect(result.block).toBe('no_passes');
    expect(CLAIM_BLOCK_MESSAGE.no_passes).toMatch(/Super Admin/);
  });

  it('reports the most fundamental reason first', () => {
    // Exempt outranks everything: telling them they are out of passes would be misleading when
    // they never needed one.
    expect(
      claimEligibility(
        claim({ isAlwaysRemote: true, remaining: 0, alreadyClaimed: true, isCombinedSession: true }),
      ).block,
    ).toBe('exempt');
  });

  it('has a message for every reason', () => {
    for (const block of ['exempt', 'no_passes', 'already_claimed', 'combined_session'] as const) {
      expect(CLAIM_BLOCK_MESSAGE[block].length).toBeGreaterThan(0);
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
