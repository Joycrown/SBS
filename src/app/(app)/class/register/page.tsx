import { AppShell } from '@/components/layout';
import { RegisterScreen } from './RegisterScreen';

export const metadata = { title: 'Register — SBS' };

// TODO: resolve the class from the signed-in profile's assignment once auth is wired in SBS-80.
const DEMO_CLASS_ID = 'class-adults-a';

export default function RegisterPage() {
  return (
    <AppShell title="Register" subtitle="Attendance, scores and offering">
      <RegisterScreen classId={DEMO_CLASS_ID} />
    </AppShell>
  );
}
