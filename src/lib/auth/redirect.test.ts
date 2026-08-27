import { describe, expect, it } from 'vitest';
import { safeNext } from './redirect';

describe('safeNext', () => {
  it('follows an app path', () => {
    expect(safeNext('/admin')).toBe('/admin');
    expect(safeNext('/class/register')).toBe('/class/register');
  });

  it('falls back when there is nothing to follow', () => {
    expect(safeNext(null)).toBeNull();
    expect(safeNext(undefined)).toBeNull();
    expect(safeNext('')).toBeNull();
  });

  it('refuses an absolute URL, so the login page cannot be used for phishing', () => {
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext('http://evil.example')).toBeNull();
  });

  it('refuses a protocol-relative URL, which also leaves the site', () => {
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('//evil.example/admin')).toBeNull();
  });

  it('refuses a backslash, which some browsers treat as a separator', () => {
    expect(safeNext('/\\evil.example')).toBeNull();
    expect(safeNext('\\\\evil.example')).toBeNull();
  });

  it('refuses a bare path with no leading slash', () => {
    expect(safeNext('admin')).toBeNull();
    expect(safeNext('evil.example')).toBeNull();
  });

  it('refuses the auth pages, so signing in cannot bounce back to sign-in', () => {
    expect(safeNext('/login')).toBeNull();
    expect(safeNext('/login?next=/admin')).toBeNull();
    expect(safeNext('/claim/abc')).toBeNull();
  });
});
