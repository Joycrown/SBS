import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminClassesPage() {
  return (
    <AppShell title="Classes" subtitle="Categories and classes for the active year">
      <PlaceholderScreen
        ticket="SBS-33"
        summary="Create classes, assign two teachers and a secretary, and review class rosters."
      />
    </AppShell>
  );
}
