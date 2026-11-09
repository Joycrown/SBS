import { AppShell } from '@/components/layout';
import { Skeleton } from '@/components/ui';

/**
 * Shown the moment a student is opened, while their page is fetched.
 *
 * A dynamic route cannot be prefetched in full, so without this a click on a student did nothing
 * visible until the server answered. This part is prefetched, so the shell and a placeholder appear
 * at once.
 */
export default function StudentProfileLoading() {
  return (
    <AppShell title="Student" subtitle="Profile, scores and enrolment history">
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    </AppShell>
  );
}
