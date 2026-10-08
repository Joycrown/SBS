import type { DateOnly } from '@/lib/data/types';

const TIME_ZONE = 'Africa/Lagos';

/*
 * There is no pretend date any more. Testing used to move the clock (NEXT_PUBLIC_TODAY_OVERRIDE and
 * the database's testing clock); it now lifts the marking rule instead, with the real date left
 * alone — see `isOpenMarking` in src/lib/config/marking.ts.
 */

/** A moment on the church's clock: the date in Lagos, and the time of day there as `HH:MM`. */
export interface ChurchTime {
  date: DateOnly;
  time: string;
}

/**
 * Now on the church's clock.
 *
 * Read fresh on every call, unlike `TODAY`: the register closes at a minute of the morning, and a
 * screen left open across it has to notice. Screens hold the result in state (`useChurchNow`), so a
 * render still sees one value from start to finish.
 */
export function churchNow(): ChurchTime {
  return {
    date: today(),
    time: new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  };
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
