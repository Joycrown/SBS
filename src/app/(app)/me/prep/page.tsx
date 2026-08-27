import { AppShell } from '@/components/layout';
import { MyPrepScreen } from './MyPrepScreen';

export const metadata = { title: 'Prep class' };

export default function MyPrepPage() {
  return (
    <AppShell title="Prep class" subtitle="Join and request a free Thursday">
      <MyPrepScreen />
    </AppShell>
  );
}
