import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function ClassDashboardPage() {
  return (
    <AppShell title="My class" subtitle="This week at a glance">
      <PlaceholderScreen
        ticket="SBS-24"
        summary="This week's register status, class averages, offering total and visitors awaiting conversion."
      />
    </AppShell>
  );
}
