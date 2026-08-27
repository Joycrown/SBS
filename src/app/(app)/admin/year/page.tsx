import { AppShell } from '@/components/layout';
import { SchoolYearScreen } from './SchoolYearScreen';

export const metadata = { title: 'School year' };

export default function AdminYearPage() {
  return (
    <AppShell title="School year" subtitle="Year, quarters and allowances">
      <SchoolYearScreen />
    </AppShell>
  );
}
