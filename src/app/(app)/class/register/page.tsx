import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function ClassRegisterPage() {
  return (
    <AppShell title="Register" subtitle="Attendance, scores and offering">
      <PlaceholderScreen
        ticket="SBS-20"
        summary="Record attendance, participation, classwork and the class offering for a Sunday."
      />
    </AppShell>
  );
}
