'use client';

import { Archive } from 'lucide-react';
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

  /*
   * Archived while they were still assigned. The screen stays in view, greyed and out of reach, so
   * it is plain the class is closed rather than broken. The database already grants nothing in an
   * archived class; `inert` keeps every control here from being reached at all, by mouse or keyboard.
   */
  if (session.isClassArchived) {
    return (
      <div className="space-y-3">
        <Card>
          <EmptyState
            icon={<Archive className="h-5 w-5" />}
            title={`${session.className ?? 'Your class'} has been archived`}
            description="Nothing can be recorded for it now. Ask the Super Admin to assign you to another class."
          />
        </Card>
        <div inert aria-hidden className="pointer-events-none select-none opacity-40 grayscale">
          <Screen classId={session.classId} />
        </div>
      </div>
    );
  }

  return <Screen classId={session.classId} />;
}
