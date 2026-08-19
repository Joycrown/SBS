import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function AdminYearPage() {
  return (
    <AppShell title="School year" subtitle="Year, quarters and allowances">
      <PlaceholderScreen
        ticket="SBS-51"
        summary="Define the school year, its four quarters, and the free Thursday allowance."
      />
    </AppShell>
  );
}
