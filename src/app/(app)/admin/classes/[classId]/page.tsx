import { AppShell } from '@/components/layout';
import { RosterScreen } from '@/app/(app)/class/students/RosterScreen';
import { ClassWorkforcePanel } from '../ClassWorkforcePanel';

export const metadata = { title: 'Class' };

export default async function AdminClassPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;

  // Workforce above the roster: who teaches the class is what an administrator opens it to change,
  // and an unassigned class cannot record a register at all.
  return (
    <AppShell title="Class" subtitle="Workforce, students and visitors">
      <div className="space-y-3">
        <ClassWorkforcePanel classId={classId} />
        <RosterScreen classId={classId} canEditRegister />
      </div>
    </AppShell>
  );
}
