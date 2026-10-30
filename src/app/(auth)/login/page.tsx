import { Suspense } from 'react';
import { AuthShell } from '@/components/layout/AuthShell';
import { LoginForm } from './LoginForm';

export const metadata = { title: 'Sign in' };

/**
 * No "claim your account" link any more: an account is created with its password already set — the
 * worker's surname — so there is nothing to claim. The footer instead says the one thing someone who
 * cannot get in actually needs to know.
 */
export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in"
      description="Sunday Bible School records"
      footer={
        <>
          New to the workforce? Your password is your surname — written twice if it is shorter than
          six letters. If it does not work, ask the Sunday Bible School administrator.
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
