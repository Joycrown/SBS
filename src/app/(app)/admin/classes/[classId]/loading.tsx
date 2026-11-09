import { AppShell } from '@/components/layout';
import { Skeleton } from '@/components/ui';

/**
 * Shown the moment a class is opened, while its page is fetched.
 *
 * A dynamic route cannot be prefetched in full, so without this a click on a class did nothing
 * visible until the server answered. This part is prefetched, so the shell and a placeholder appear
 * at once.
 */
export default function AdminClassLoading() {
  return (
    <AppShell title="Class" subtitle="Workforce, students and records by year">
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    </AppShell>
  );
}
