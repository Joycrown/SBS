import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminPassesPage() {
  return (
    <AppShell title="Pass requests" subtitle="Free Thursday requests and grants">
      <PlaceholderScreen
        ticket="SBS-45"
        summary="Review requests for the coming Thursday and grant up to two extra passes a week."
      />
    </AppShell>
  );
}
