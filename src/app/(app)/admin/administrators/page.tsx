import { AppShell } from '@/components/layout';
import { AdministratorsScreen } from './AdministratorsScreen';

export const metadata = { title: 'Administrators — SBS' };

export default function AdministratorsPage() {
  return (
    <AppShell title="Administrators" subtitle="Who can administer the school">
      <AdministratorsScreen />
    </AppShell>
  );
}
