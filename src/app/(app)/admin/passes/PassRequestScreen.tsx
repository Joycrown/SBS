'use client';

import { Inbox } from 'lucide-react';
import { Card, EmptyState, Skeleton } from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { PassRequestQueue } from './PassRequestQueue';

/**
 * The Super Admin's own screen for deciding online prep requests.
 *
 * The same queue that appears on the Attendance screen, given a page of its own so waiting requests
 * can be found without going by way of marking a register — and so the sidebar can carry a count.
 *
 * Unlike on Attendance, an empty queue is stated rather than hidden. There, nothing waiting means
 * one less thing between an administrator and the register; here, a blank page would read as the
 * screen having failed to load.
 */
export function PassRequestScreen() {
  const { session, isReady } = useSession();

  if (!isReady) {
    return <Skeleton className="h-64 w-full" />;
  }

  const schoolYearId = session?.schoolYearId ?? '';

  if (schoolYearId === '') {
    return (
      <Card>
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title="No active school year"
          description="Set one up before workers can ask to attend prep online."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <PassRequestQueue schoolYearId={schoolYearId} showWhenEmpty />
    </div>
  );
}
