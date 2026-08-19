import { AppShell } from '@/components/layout';
import { MyAttendance } from '../MyAttendance';

export const metadata = { title: 'My attendance — SBS' };

export default function MyAttendancePage() {
  return (
    <AppShell title="My attendance" subtitle="Thursday and Sunday records">
      <MyAttendance />
    </AppShell>
  );
}
