import { describe, expect, it } from 'vitest';
import { isSendable, routeRecipient } from './config';

const STAGING = false;
const PRODUCTION = true;

describe('isSendable outside production', () => {
  it('allows an allowlisted test address', () => {
    expect(isSendable('grace@example.org', STAGING)).toBe(true);
    expect(isSendable('worker@test.local', STAGING)).toBe(true);
  });

  it('refuses a real address, so staging cannot email a worker', () => {
    expect(isSendable('grace.adeyemi@gmail.com', STAGING)).toBe(false);
    expect(isSendable('someone@church.org.ng', STAGING)).toBe(false);
  });

  it("allows the church's own domain, so a developer can test against a real inbox", () => {
    expect(isSendable('admin@gofamintpsakure.org', STAGING)).toBe(true);
  });

  it('ignores surrounding whitespace and case', () => {
    expect(isSendable('  Grace@EXAMPLE.ORG  ', STAGING)).toBe(true);
  });

  it('is not fooled by an allowlisted domain in the local part', () => {
    expect(isSendable('example.org@gmail.com', STAGING)).toBe(false);
  });

  it('refuses a lookalike domain', () => {
    expect(isSendable('worker@notexample.org', STAGING)).toBe(false);
  });

  it('refuses a blank address', () => {
    expect(isSendable('', STAGING)).toBe(false);
  });
});

describe('isSendable in production', () => {
  it('allows any address', () => {
    expect(isSendable('grace.adeyemi@gmail.com', PRODUCTION)).toBe(true);
    expect(isSendable('worker@example.org', PRODUCTION)).toBe(true);
  });
});

describe('routeRecipient', () => {
  const STAGING_ENV = false;
  const NO_OVERRIDE = undefined;

  it('sends nowhere when a real address is neither allowlisted nor redirected', () => {
    expect(routeRecipient('grace.adeyemi@gmail.com', STAGING_ENV, NO_OVERRIDE)).toBeNull();
  });

  it('redirects a blocked address to the override rather than dropping it', () => {
    expect(routeRecipient('grace.adeyemi@gmail.com', STAGING_ENV, 'dev@example.org')).toBe(
      'dev@example.org',
    );
  });

  it('redirects allowlisted addresses too, so one inbox receives the whole run', () => {
    expect(routeRecipient('worker@example.org', STAGING_ENV, 'dev@example.org')).toBe(
      'dev@example.org',
    );
  });

  it('ignores an override that is only whitespace', () => {
    expect(routeRecipient('grace.adeyemi@gmail.com', STAGING_ENV, '   ')).toBeNull();
  });

  it('delivers to the real recipient when staging is switched to deliver to everyone', () => {
    expect(routeRecipient('grace.adeyemi@gmail.com', STAGING_ENV, NO_OVERRIDE, true)).toBe(
      'grace.adeyemi@gmail.com',
    );
  });

  it('lets the override win over delivering to everyone, so one inbox can still take it all', () => {
    expect(routeRecipient('grace.adeyemi@gmail.com', STAGING_ENV, 'dev@example.org', true)).toBe(
      'dev@example.org',
    );
  });

  it('never redirects in production, where mail must reach the person it names', () => {
    expect(routeRecipient('grace.adeyemi@gmail.com', PRODUCTION, 'dev@example.org')).toBe(
      'grace.adeyemi@gmail.com',
    );
  });
});
