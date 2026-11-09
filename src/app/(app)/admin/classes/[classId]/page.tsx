import { AppShell } from '@/components/layout';
import { AdminClassScreen } from '../AdminClassScreen';

export const metadata = { title: 'Class' };

/**
 * No classes at build time, but each one rendered on its first visit and served from the cache after.
 *
 * The page is the same for everyone — the shell and a client screen that loads the class itself,
 * through RLS — so there is nothing in it to keep per person. Without this every visit to every class
 * waited on a server function, and on a cold one that was the slowest part of opening the page.
 */
export function generateStaticParams(): Array<{ classId: string }> {
  return [];
}

export default async function AdminClassPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;

  return (
    <AppShell title="Class" subtitle="Workforce, students and records by year">
      <AdminClassScreen classId={classId} />
    </AppShell>
  );
}
