'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import { Button, Field, Input, PasswordInput } from '@/components/ui';
import { safeNext } from '@/lib/auth/redirect';
import { formatPhone, SIGN_IN_MESSAGES, validateSignIn } from '@/lib/domain/credentials';
import type { NavHref } from '@/lib/domain/navigation';

const GENERIC_FAILURE = 'That phone number and password do not match';

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);

  async function signIn(): Promise<void> {
    try {
      const response = await fetch('/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password }),
      });

      const body = (await response.json().catch(() => null)) as {
        redirectTo?: NavHref;
        error?: string;
      } | null;

      if (!response.ok) {
        setAuthError(body?.error ?? GENERIC_FAILURE);
        setSubmitting(false);
        return;
      }

      // The server decides the destination from the roles it just read. A `next` from the
      // middleware wins, so a deep link resumes where the visitor was headed.
      const landing = body?.redirectTo ?? '/me/attendance';
      router.push(safeNext(searchParams.get('next')) ?? landing);
    } catch {
      setAuthError('Could not reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    if (isSubmitting) return;

    setAuthError(null);
    const problem = validateSignIn(phone, password);
    if (problem !== null) {
      setFieldError(SIGN_IN_MESSAGES[problem]);
      return;
    }

    setFieldError(null);
    setSubmitting(true);
    void signIn();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {authError === null ? null : (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-subtle px-3.5 py-3"
        >
          <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
          <p className="text-sm text-danger">{authError}</p>
        </div>
      )}

      <Field label="Phone number" required error={fieldError ?? undefined}>
        <Input
          name="phone"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0803 000 0000"
          value={phone}
          onChange={(event) => {
            setPhone(formatPhone(event.target.value));
            setFieldError(null);
          }}
        />
      </Field>

      <Field label="Password" required>
        <PasswordInput
          name="password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setFieldError(null);
          }}
        />
      </Field>

      <div className="flex justify-end">
        <Link
          href="/reset-password"
          className="rounded text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          Forgot password?
        </Link>
      </div>

      <Button type="submit" fullWidth isLoading={isSubmitting}>
        {isSubmitting ? 'Signing in' : 'Sign in'}
      </Button>
    </form>
  );
}
