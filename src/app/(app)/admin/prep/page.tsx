import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminPrepPage() {
  return (
    <AppShell title="Prep class" subtitle="Thursday preparatory sessions">
      <PlaceholderScreen
        ticket="SBS-43"
        summary="Mark physical prep attendance and review each session."
      />
    </AppShell>
  );
}
