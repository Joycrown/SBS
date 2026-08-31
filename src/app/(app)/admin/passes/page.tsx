import { AppShell } from '@/components/layout';
import { PassRequestScreen } from './PassRequestScreen';

export const metadata = { title: 'Pass requests — SBS' };

export default function PassRequestsPage() {
  return (
    <AppShell title="Pass requests" subtitle="Who has asked to attend prep online">
      <PassRequestScreen />
    </AppShell>
  );
}
