import { AppShell } from '@/components/layout';
import { AttendanceAdminScreen } from './AttendanceAdminScreen';

export const metadata = { title: 'Workforce attendance — SBS' };

export default function AttendancePage() {
  return (
    <AppShell title="Workforce attendance" subtitle="Thursday prep and Sunday teaching">
      <AttendanceAdminScreen />
    </AppShell>
  );
}
