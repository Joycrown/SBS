import { describe, expect, it } from 'vitest';
import { isAuthorisedCron } from './auth';

describe('cron auth', () => {
  it('accepts the configured secret', () => {
    process.env.CRON_SECRET = 'test-secret';
    const req = new Request('https://x/y', { headers: { authorization: 'Bearer test-secret' } });
    expect(isAuthorisedCron(req)).toBe(true);
  });

  it('refuses a wrong secret', () => {
    process.env.CRON_SECRET = 'test-secret';
    const req = new Request('https://x/y', { headers: { authorization: 'Bearer wrong' } });
    expect(isAuthorisedCron(req)).toBe(false);
  });

  it('refuses when no header is sent', () => {
    process.env.CRON_SECRET = 'test-secret';
    expect(isAuthorisedCron(new Request('https://x/y'))).toBe(false);
  });

  it('refuses everything when the secret is unset, rather than defaulting open', () => {
    process.env.CRON_SECRET = '';
    const req = new Request('https://x/y', { headers: { authorization: 'Bearer ' } });
    expect(isAuthorisedCron(req)).toBe(false);
  });
});
