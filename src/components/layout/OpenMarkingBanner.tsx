'use client';

import { LockOpen } from 'lucide-react';
import { OPEN_MARKING, REGISTER_CLOSES_LABEL } from '@/lib/domain/sessionAccess';

/**
 * Says so, on every screen, when this deployment has open marking on.
 *
 * Without it the setting is invisible: a tester marking last month's register sees nothing unusual,
 * and could take the same freedom for granted in production. Records saved here are still real.
 *
 * Never renders in production — `isOpenMarking` refuses the variable there.
 */
export function OpenMarkingBanner() {
  if (!OPEN_MARKING) return null;

  return (
    <div className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-center text-xs font-semibold text-white">
      <LockOpen aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span>
        Open marking — every Sunday can be marked here. Production closes registers at{' '}
        {REGISTER_CLOSES_LABEL} on the day.
      </span>
    </div>
  );
}
