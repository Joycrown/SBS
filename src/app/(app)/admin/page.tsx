import { AppShell } from '@/components/layout';
import { AdminDashboard } from './AdminDashboard';

export const metadata = { title: 'Dashboard' };

export default function AdminDashboardPage() {
  return (
    <AppShell title="Dashboard" subtitle="Sunday Bible School at a glance">
      <AdminDashboard />
    </AppShell>
  );
}
