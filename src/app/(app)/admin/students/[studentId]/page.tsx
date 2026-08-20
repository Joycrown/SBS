import { AppShell } from '@/components/layout';
import { StudentProfile } from './StudentProfile';

export const metadata = { title: 'Student — SBS' };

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
