import { describe, expect, it } from 'vitest';
import { ALLOWED_SOURCES, PARTICIPANT_GRANTS, TOKEN_TTL_SECONDS, prepRoomName } from './config';

describe('prepRoomName', () => {
  it('names a room from the session date', () => {
    expect(prepRoomName('2026-09-10')).toBe('sbs-prep-2026-09-10');
  });

  it('is stable, so a reconnecting worker rejoins the same room', () => {
    expect(prepRoomName('2026-09-10')).toBe(prepRoomName('2026-09-10'));
  });

  it('gives each Thursday its own room', () => {
    expect(prepRoomName('2026-09-10')).not.toBe(prepRoomName('2026-09-17'));
  });
});

describe('token and grants', () => {
  it('outlives the longest combined session', () => {
    const longestSessionMinutes = 200;

    expect(TOKEN_TTL_SECONDS).toBeGreaterThan(longestSessionMinutes * 60);
  });

  it('lets every participant speak, per the PRD', () => {
    expect(PARTICIPANT_GRANTS.canPublish).toBe(true);
    expect(PARTICIPANT_GRANTS.canSubscribe).toBe(true);
  });

  it('permits the microphone only, keeping usage on the audio tier', () => {
    expect([...ALLOWED_SOURCES]).toEqual(['microphone']);
  });
});
