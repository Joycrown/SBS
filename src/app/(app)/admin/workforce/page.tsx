import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminWorkforcePage() {
  return (
    <AppShell title="Workforce" subtitle="Teachers and secretaries">
      <PlaceholderScreen
        ticket="SBS-40"
        summary="Workforce roster with class assignment, always-remote flag and attendance rate."
      />
    </AppShell>
  );
}
