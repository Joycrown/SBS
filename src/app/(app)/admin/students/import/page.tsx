import { AppShell } from '@/components/layout';
import { ImportScreen } from './ImportScreen';

export const metadata = { title: 'Import students — SBS' };

export default function ImportStudentsPage() {
  return (
    <AppShell title="Import students" subtitle="Bulk upload from a CSV file">
      <ImportScreen />
    </AppShell>
  );
}
