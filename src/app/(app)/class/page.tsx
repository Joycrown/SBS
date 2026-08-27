import { AppShell, AssignedClass } from '@/components/layout';
import { ClassDashboard } from './ClassDashboard';

export const metadata = { title: 'My class' };

export default function ClassDashboardPage() {
  return (
    <AppShell title="My class" subtitle="This week at a glance">
      <AssignedClass screen={ClassDashboard} />
    </AppShell>
  );
}
