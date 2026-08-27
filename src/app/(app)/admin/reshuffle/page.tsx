import { AppShell } from '@/components/layout';
import { ReshuffleScreen } from './ReshuffleScreen';

export const metadata = { title: 'Annual reshuffle' };

export default function AdminReshufflePage() {
  return (
    <AppShell title="Annual reshuffle" subtitle="Redistribute students within a category">
      <ReshuffleScreen />
    </AppShell>
  );
}
