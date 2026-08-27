import { AppShell } from '@/components/layout';
import { RosterScreen } from '@/app/(app)/class/students/RosterScreen';

export const metadata = { title: 'Class roster' };

export default async function AdminClassRosterPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;

  return (
    <AppShell title="Class roster" subtitle="Students and visitors in this class">
      <RosterScreen classId={classId} canEditRegister />
    </AppShell>
  );
}
