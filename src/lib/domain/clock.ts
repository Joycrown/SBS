import type { DateOnly } from '@/lib/data/types';

const TIME_ZONE = 'Africa/Lagos';

/**
 * A date to stand in for today, when one is configured and permitted.
 *
 * Read from `process.env` directly rather than through `publicEnv()`, because the clock is used by
 * scripts and server code that have no reason to validate the whole public schema. The literal
 * references are required either way: Next inlines `NEXT_PUBLIC_*` only where it sees the full name.
 *
 * Refused in production, whatever the variable says. It was briefly honoured everywhere, when there
 * was one deployment and testing the register before the school year began had nowhere else to
 * happen. Now that production is its own project holding real records, a forged date there would
 * write a register against a Sunday that has not happened and reopen ones meant to be closed — and
 * the cost of leaving the variable set by accident is far higher than the cost of ignoring it.
 *
 * Testing belongs on staging, where the variable is honoured and the data is expendable.
 */
function overrideDate(): DateOnly | null {
  if (process.env.NEXT_PUBLIC_ENVIRONMENT === 'production') return null;

  const configured = process.env.NEXT_PUBLIC_TODAY_OVERRIDE?.trim() ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(configured) ? configured : null;
}

/** Whether the app is running on a pretend date, so screens can say so rather than mislead. */
export function overriddenToday(): DateOnly | null {
  return overrideDate();
}

/**
 * Today in Lagos, not in the viewer's zone.
 *
 * The register's edit window and which Sunday is open are decided by the church's calendar, so a
 * worker travelling abroad must not see a different Sunday from the one their class is recording.
 * Lagos has no daylight saving, but formatting in the zone rather than adding a fixed offset keeps
 * this correct regardless.
 */
export function today(): DateOnly {
  const pretend = overrideDate();
  if (pretend !== null) return pretend;

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Evaluated once per page load. Screens compare dates during a render pass, and a value that
 * changed mid-render could show a Sunday as both open and closed.
 */
export const TODAY: DateOnly = today();
