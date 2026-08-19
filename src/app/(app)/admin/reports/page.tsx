import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminReportsPage() {
  return (
    <AppShell title="Reports" subtitle="Scores, offering and attendance">
      <PlaceholderScreen
        ticket="SBS-53"
        summary="Export registers, rank scores for prizes and summarise offering by quarter."
      />
    </AppShell>
  );
}
