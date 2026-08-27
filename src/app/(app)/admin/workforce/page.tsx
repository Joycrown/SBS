import { AppShell } from '@/components/layout';
import { WorkforceScreen } from './WorkforceScreen';

export const metadata = { title: 'Workforce' };

export default function AdminWorkforcePage() {
  return (
    <AppShell title="Workforce" subtitle="Teachers and secretaries">
      <WorkforceScreen />
    </AppShell>
  );
}
