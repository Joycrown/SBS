'use client';

import { useState } from 'react';
import { Inbox } from 'lucide-react';
import { Card, EmptyState, Skeleton } from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { PassRequestQueue } from './PassRequestQueue';
import { PrepScheduleCard } from './PrepScheduleCard';

/**
 * The Super Admin's own screen for the prep class: which classes are online for everyone, and who
 * has asked to attend online.
 *
 * The queue was given a page of its own so waiting requests can be found without going by way of
 * marking a register — and so the sidebar can carry a count. The classes sit above it because they
 * decide it: a class made online for everyone needs no requests at all.
 *
 * An empty queue is stated rather than hidden. A blank space under the classes would read as the
 * queue having failed to load.
 */
export function PassRequestScreen() {
  const { session, isReady } = useSession();
  // Bumped when a class changes, so the queue reloads for whichever class it now faces.
  const [version, setVersion] = useState(0);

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
      <PrepScheduleCard
        schoolYearId={schoolYearId}
        onChanged={() => setVersion((value) => value + 1)}
      />
      <PassRequestQueue key={version} schoolYearId={schoolYearId} showWhenEmpty />
    </div>
  );
}
