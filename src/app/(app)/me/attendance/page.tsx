import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function MyAttendancePage() {
  return (
    <AppShell title="My attendance" subtitle="Thursday and Sunday records">
      <PlaceholderScreen
        ticket="SBS-48"
        summary="Own prep and Sunday attendance by quarter, with the cause of every absence."
      />
    </AppShell>
  );
}
