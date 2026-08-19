import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminDashboardPage() {
  return (
    <AppShell title="Dashboard" subtitle="Sunday Bible School at a glance">
      <PlaceholderScreen
        ticket="SBS-50"
        summary="Registers outstanding this week, enrolment by category, offering totals and pending pass requests."
      />
    </AppShell>
  );
}
