import { Suspense } from 'react';
import Link from 'next/link';
import { AuthShell } from '@/components/layout/AuthShell';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Sign in' };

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
      {/* The form reads `?next=`, which is only known per request, so the shell prerenders and the
          form itself streams in. */}
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
