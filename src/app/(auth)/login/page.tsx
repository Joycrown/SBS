import Link from 'next/link';
import { AuthShell } from '@/components/layout/AuthShell';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Sign in — SBS' };

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in"
      description="Sunday Bible School records"
      footer={
        <>
          Invited but not set up?{' '}
          <Link href="/claim" className="font-medium text-primary hover:underline">
            Claim your account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
