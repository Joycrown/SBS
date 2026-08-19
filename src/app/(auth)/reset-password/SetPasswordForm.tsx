'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Button, Field, PasswordInput, PasswordRules } from '@/components/ui';
import { isValidPassword } from '@/lib/domain/credentials';

export function SetPasswordForm() {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);
  const [isDone, setDone] = useState(false);

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    if (isSubmitting) return;

    if (!isValidPassword(password)) {
      setError('Your password does not meet the rules below');
      return;
    }
    if (password !== confirmation) {
      setError('Both passwords must match');
      return;
    }

    setError(null);
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setDone(true);
    }, 600);
  }

  if (isDone) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle text-success">
          <CheckCircle2 aria-hidden className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">Password updated</p>
        <p className="mt-1 text-sm text-slate-500">Sign in with your new password.</p>
        <Link
          href="/login"
          className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Field label="New password" required error={error ?? undefined}>
        <PasswordInput
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
        />
      </Field>

      <PasswordRules value={password} />

      <Field label="Confirm password" required>
        <PasswordInput
          name="confirmation"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => {
            setConfirmation(event.target.value);
            setError(null);
          }}
        />
      </Field>

      <Button type="submit" fullWidth isLoading={isSubmitting}>
        {isSubmitting ? 'Saving' : 'Set password'}
      </Button>
    </form>
  );
}
