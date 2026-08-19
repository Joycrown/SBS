import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminAuditPage() {
  return (
    <AppShell title="Audit log" subtitle="Every change to a record">
      <PlaceholderScreen
        ticket="SBS-54"
        summary="Chronological log of edits with actor, field, old value and new value."
      />
    </AppShell>
  );
}
