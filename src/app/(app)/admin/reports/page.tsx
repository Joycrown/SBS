import { AppShell } from '@/components/layout';
import { ReportsScreen } from './ReportsScreen';

export const metadata = { title: 'Reports' };

export default function AdminReportsPage() {
  return (
    <AppShell title="Reports" subtitle="Scores, offering and attendance">
      <ReportsScreen />
    </AppShell>
  );
}
