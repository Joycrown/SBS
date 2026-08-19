import { AppShell } from '@/components/layout';
import { RosterScreen } from './RosterScreen';

export const metadata = { title: 'Roster — SBS' };

// TODO: resolve the class from the signed-in profile's assignment once auth is wired in SBS-80.
const DEMO_CLASS_ID = 'class-adults-a';

export default function ClassStudentsPage() {
  return (
    <AppShell title="Roster" subtitle="Students in my class">
      <RosterScreen classId={DEMO_CLASS_ID} />
    </AppShell>
  );
}
