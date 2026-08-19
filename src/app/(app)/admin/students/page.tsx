import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminStudentsPage() {
  return (
    <AppShell title="Students" subtitle="All students across every category">
      <PlaceholderScreen
        ticket="SBS-30"
        summary="Search, filter and page the full student roster, with CSV import and export."
      />
    </AppShell>
  );
}
