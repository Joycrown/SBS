import { AppShell } from '@/components/layout';
import { PassRequestScreen } from './PassRequestScreen';

export const metadata = { title: 'Prep & passes — SBS' };

export default function PassRequestsPage() {
  return (
    <AppShell
      title="Prep & passes"
      subtitle="Online prep classes, and who has asked to attend online"
    >
      <PassRequestScreen />
    </AppShell>
  );
}
