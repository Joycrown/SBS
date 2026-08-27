'use client';

import { Card, EmptyState, Skeleton } from '@/components/ui';
import { useSession } from './SessionProvider';

export interface ClassScreenProps {
  classId: string;
}

/**
 * Supplies the signed-in worker's own class to a class screen.
 *
 * The class is never taken from the URL: a worker may only see their own, and the assignment on
 * their profile is the single place that is decided. RLS enforces it as well, so a crafted request
 * would return nothing, but resolving it here means the screens never have to ask.
 *
 * Takes the screen as a component rather than a render prop, because a function cannot be passed
 * from a server component to a client one.
 */
export function AssignedClass({ screen: Screen }: { screen: React.ComponentType<ClassScreenProps> }) {
  const { session, isReady } = useSession();

  if (!isReady) return <Skeleton className="h-64 w-full" />;

  if (session === null || session.classId === null) {
    return (
      <Card>
        <EmptyState
          title="You are not assigned to a class"
          description="Class screens open once an administrator assigns you to a class for this year."
        />
      </Card>
    );
  }

  return <Screen classId={session.classId} />;
}
