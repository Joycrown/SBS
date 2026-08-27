'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import { formatPhone, isValidPhone } from '@/lib/domain/credentials';

export function ResetRequestForm() {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);
  const [isSent, setSent] = useState(false);

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    if (isSubmitting) return;

    if (phone.trim() === '') {
      setError('Enter your phone number');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Enter an 11-digit Nigerian phone number');
      return;
    }

    setError(null);
    setSubmitting(true);
    void request();
  }

  async function request(): Promise<void> {
    try {
      await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
    } catch {
      // Swallowed on purpose: a network error and an unknown number must look the same, or the
      // difference tells an attacker which numbers have accounts.
    }

    setSubmitting(false);
    setSent(true);
  }

  if (isSent) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle text-success">
          <MailCheck aria-hidden className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">Check your email</p>
        {/* Identical whether or not the account exists, so nothing is disclosed. */}
        <p className="mt-1 text-sm text-slate-500">
          If that phone number belongs to an account, we have sent a reset link to its email
          address. The link expires in one hour.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-slate-500">
        Enter the phone number you sign in with. We will email a reset link to the address on your
        record.
      </p>

      <Field label="Phone number" required error={error ?? undefined}>
        <Input
          name="phone"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0803 000 0001"
          value={phone}
          onChange={(event) => {
            setPhone(formatPhone(event.target.value));
            setError(null);
          }}
        />
      </Field>

      <Button type="submit" fullWidth isLoading={isSubmitting}>
        {isSubmitting ? 'Sending' : 'Send reset link'}
      </Button>

      <Link
        href="/login"
        className="block text-center text-sm font-medium text-primary hover:underline"
      >
        Back to sign in
      </Link>
    </form>
  );
}
