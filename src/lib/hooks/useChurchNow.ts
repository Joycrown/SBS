'use client';

import { useEffect, useState } from 'react';
import { churchNow, type ChurchTime } from '@/lib/domain/clock';

/**
 * Now on the church's clock, kept current while the screen is open.
 *
 * A register open on a phone at 10:14 has to lock itself at 10:15 rather than go on accepting marks
 * the database will refuse. Checked every 15 seconds; a new value is only set when the minute
 * actually changes, so nothing re-renders in between.
 */
export function useChurchNow(intervalMs = 15_000): ChurchTime {
  const [now, setNow] = useState(churchNow);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = churchNow();
      setNow((current) =>
        current.date === next.date && current.time === next.time ? current : next,
      );
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return now;
}
