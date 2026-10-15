import { AppShell } from '@/components/layout';
import { ClassesScreen } from './ClassesScreen';

export const metadata = { title: 'Classes' };

export default function AdminClassesPage() {
  return (
    <AppShell title="Classes" subtitle="This year's classes, and every year before it">
      <ClassesScreen />
    </AppShell>
  );
}
