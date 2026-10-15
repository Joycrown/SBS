import { AppShell } from '@/components/layout';
import { AdminClassScreen } from '../AdminClassScreen';

export const metadata = { title: 'Class' };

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
