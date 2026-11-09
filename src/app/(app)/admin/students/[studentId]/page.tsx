import { AppShell } from '@/components/layout';
import { StudentProfile } from './StudentProfile';

export const metadata = { title: 'Student' };

/**
 * No students at build time, but each one rendered on their first visit and served from the cache
 * after.
 *
 * The page is the same for everyone — the shell and a client screen that loads the student itself,
 * through RLS — so there is nothing in it to keep per person. Without this every visit to every
 * student waited on a server function, and on a cold one that was the slowest part of opening it.
 */
export function generateStaticParams(): Array<{ studentId: string }> {
  return [];
}

export default async function StudentProfilePage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;

  return (
    <AppShell title="Student" subtitle="Profile, scores and enrolment history">
      <StudentProfile studentId={studentId} />
    </AppShell>
  );
}
