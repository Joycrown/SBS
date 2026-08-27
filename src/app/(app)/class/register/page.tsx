import { AppShell, AssignedClass } from '@/components/layout';
import { RegisterScreen } from './RegisterScreen';

export const metadata = { title: 'Register' };

export default function RegisterPage() {
  return (
    <AppShell title="Register" subtitle="Attendance, scores and offering">
      <AssignedClass screen={RegisterScreen} />
    </AppShell>
  );
}
