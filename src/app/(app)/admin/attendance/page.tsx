import { AppShell } from '@/components/layout';
import { AttendanceAdminScreen } from './AttendanceAdminScreen';

export const metadata = { title: 'Attendance — SBS' };

export default function AttendancePage() {
  return (
    <AppShell title="Attendance" subtitle="Thursday prep and Sunday teaching">
      <AttendanceAdminScreen />
    </AppShell>
  );
}
