import type { DateOnly } from '@/lib/data/types';

const TIME_ZONE = 'Africa/Lagos';

/**
 * Today in Lagos, not in the viewer's zone.
 *
 * The register's edit window and which Sunday is open are decided by the church's calendar, so a
 * worker travelling abroad must not see a different Sunday from the one their class is recording.
 * Lagos has no daylight saving, but formatting in the zone rather than adding a fixed offset keeps
 * this correct regardless.
 */
export function today(): DateOnly {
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
