import { AppShell } from '@/components/layout';
import { WorkerImportScreen } from './WorkerImportScreen';

export const metadata = { title: 'Import workforce' };

export default function ImportWorkforcePage() {
  return (
    <AppShell title="Import workforce" subtitle="Bulk upload and invitations">
      <WorkerImportScreen />
    </AppShell>
  );
}
