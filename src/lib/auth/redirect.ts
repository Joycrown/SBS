import type { NavHref } from '@/lib/domain/navigation';

/**
 * Only same-site paths are followed after sign-in.
 *
 * `next` comes from the query string, and `//evil.com` or `https://evil.com` are both valid values
 * there. Following either would turn the login page into an open redirect, which is exactly the
 * shape a phishing link needs: a real church URL that lands somewhere else.
 */
export function safeNext(value: string | null | undefined): NavHref | null {
  if (value === undefined || value === null || value === '') return null;

  // Protocol-relative and absolute URLs both leave the site.
  if (!value.startsWith('/') || value.startsWith('//')) return null;

  // A backslash is treated as a separator by some browsers, so `/\evil.com` can escape too.
  if (value.includes('\\')) return null;

  // Only the app's own routes, never back to an auth page.
  if (value.startsWith('/login') || value.startsWith('/claim')) return null;

  return value as NavHref;
}
