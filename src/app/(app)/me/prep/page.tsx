import { AppShell } from '@/components/layout';
import { PlaceholderScreen } from '@/components/layout/PlaceholderScreen';

export default function MyPrepPage() {
  return (
    <AppShell title="Prep class" subtitle="Join and request a free Thursday">
      <PlaceholderScreen
        ticket="SBS-44"
        summary="Request a free Thursday before the Wednesday cutoff and join the audio room."
      />
    </AppShell>
  );
}
