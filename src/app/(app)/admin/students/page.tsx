import { AppShell } from '@/components/layout';
import { StudentsScreen } from './StudentsScreen';

export const metadata = { title: 'Students' };

export default function AdminStudentsPage() {
  return (
    <AppShell title="Students" subtitle="All students across every category">
      <StudentsScreen />
    </AppShell>
  );
}
