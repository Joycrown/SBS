import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function ClassStudentsPage() {
  return (
    <AppShell title="Roster" subtitle="Students in my class">
      <PlaceholderScreen
        ticket="SBS-22"
        summary="Add or remove students from the class, preserving their register history."
      />
    </AppShell>
  );
}
