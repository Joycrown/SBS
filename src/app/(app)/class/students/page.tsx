import { AppShell, AssignedClass } from '@/components/layout';
import { RosterScreen } from './RosterScreen';

export const metadata = { title: 'Roster' };

export default function ClassStudentsPage() {
  return (
    <AppShell title="Roster" subtitle="Students in my class">
      <AssignedClass screen={RosterScreen} />
    </AppShell>
  );
}
