'use client';

import { CalendarClock } from 'lucide-react';
import { overriddenToday } from '@/lib/domain/clock';
import { formatDate } from '@/lib/domain/calendar';

/**
 * Says so, loudly, when the app is running on a pretend date.
 *
 * Without this the override is invisible: a register recorded under it looks ordinary, and whoever
 * enters it has no way to know the Sunday they are marking is not the Sunday it is. Anything written
 * while this is showing is real data on a date chosen by a setting.
 *
 * Never renders in production — `overriddenToday` refuses the variable there.
 */
export function PretendDateBanner() {
  const pretend = overriddenToday();
  if (pretend === null) return null;

  return (
    <div className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-center text-xs font-semibold text-white">
      <CalendarClock aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span>
        Testing mode — the app believes today is {formatDate(pretend)}. Records saved now are real.
      </span>
    </div>
  );
}
