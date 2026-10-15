import { describe, expect, it } from 'vitest';
import { byUrgency, invitationState, needsResend } from './invitations';

const NOW = new Date('2026-10-15T12:00:00Z');

describe('invitationState', () => {
  it('reads a claimed invitation as signed in, whatever its date', () => {
    expect(invitationState({ status: 'claimed', expiresAt: '2026-01-01T00:00:00Z' }, NOW)).toBe(
      'signed_in',
    );
  });

  it('expires a pending invitation by the clock', () => {
    expect(invitationState({ status: 'pending', expiresAt: '2026-10-14T00:00:00Z' }, NOW)).toBe(
      'expired',
    );
    expect(invitationState({ status: 'pending', expiresAt: '2026-10-20T00:00:00Z' }, NOW)).toBe(
      'pending',
    );
  });

  it('keeps a stored expired or revoked status', () => {
    expect(invitationState({ status: 'expired', expiresAt: '2026-12-01T00:00:00Z' }, NOW)).toBe(
      'expired',
    );
    expect(invitationState({ status: 'revoked', expiresAt: '2026-12-01T00:00:00Z' }, NOW)).toBe(
      'revoked',
    );
  });
});

describe('needsResend', () => {
  it('is for everyone who has not got in, and nobody else', () => {
    expect(needsResend('pending')).toBe(true);
    expect(needsResend('expired')).toBe(true);
    expect(needsResend('signed_in')).toBe(false);
    expect(needsResend('revoked')).toBe(false);
  });
});

describe('byUrgency', () => {
  it('puts expired before pending, and signed in last', () => {
    const states = ['signed_in', 'pending', 'expired'] as const;

    expect([...states].sort(byUrgency)).toEqual(['expired', 'pending', 'signed_in']);
  });
});
