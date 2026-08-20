import { AppShell } from '@/components/layout';
import { ClassesScreen } from './ClassesScreen';

export const metadata = { title: 'Classes — SBS' };

export default function AdminClassesPage() {
  return (
    <AppShell title="Classes" subtitle="Categories and classes for the active year">
      <ClassesScreen />
    </AppShell>
  );
}
