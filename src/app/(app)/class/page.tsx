import { AppShell } from '@/components/layout';
import { ClassDashboard } from './ClassDashboard';

export const metadata = { title: 'My class — SBS' };

// TODO: resolve the class from the signed-in profile's assignment once auth is wired in SBS-80.
const DEMO_CLASS_ID = 'class-adults-a';

export default function ClassDashboardPage() {
  return (
    <AppShell title="My class" subtitle="This week at a glance">
      <ClassDashboard classId={DEMO_CLASS_ID} />
    </AppShell>
  );
}
