import { AppShell } from '@/components/layout';
import { AccountScreen } from './AccountScreen';

export const metadata = { title: 'Your account — SBS' };

export default function AccountPage() {
  return (
    <AppShell title="Your account" subtitle="Your details and password">
      <AccountScreen />
    </AppShell>
  );
}
