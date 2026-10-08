import { AppShell } from '@/components/layout';
import { LiveAttendanceScreen } from './LiveAttendanceScreen';

export const metadata = { title: 'Live attendance' };

/** Full screen, without the sidebar: it is put on a projector and read from across the room. */
export default function LiveAttendancePage() {
  return (
    <AppShell title="Live attendance" isBare>
      <LiveAttendanceScreen />
    </AppShell>
  );
}
