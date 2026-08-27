import { AppShell, AssignedClass } from '@/components/layout';
import { ClassHistoryScreen } from './ClassHistoryScreen';

export const metadata = { title: 'Class history' };

export default function ClassHistoryPage() {
  return (
    <AppShell title="Class history" subtitle="Every Sunday this quarter">
      <AssignedClass screen={ClassHistoryScreen} />
    </AppShell>
  );
}
