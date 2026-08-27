'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { Button, Field, Input, PasswordInput, PasswordRules } from '@/components/ui';
import { formatPhone, isValidPassword, isValidPhone } from '@/lib/domain/credentials';

interface Invited {
  fullName: string;
  phone: string;
  email: string;
  className: string | null;
  position: string | null;
}

type Step = 'verify' | 'confirm' | 'password' | 'done';

export function ClaimFlow() {
  const [step, setStep] = useState<Step>('verify');
  const [invited, setInvited] = useState<Invited | null>(null);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);

  async function verify(): Promise<void> {
    try {
      const response = await fetch(`/api/auth/claim?phone=${encodeURIComponent(phone)}`);
      const body = (await response.json().catch(() => null)) as (Invited & { error?: string }) | null;

      if (!response.ok || body === null) {
        // Says nothing about who was invited, only that this number is not among them.
        setError(body?.error ?? 'We could not find an invitation for that phone number.');
        setSubmitting(false);
        return;
      }

      setInvited(body);
      setError(null);
      setSubmitting(false);
      setStep('confirm');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  function handleVerify(event: React.FormEvent): void {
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
    void verify();
  }

  async function createAccount(): Promise<void> {
    try {
      const response = await fetch('/api/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password }),
      });

      const body = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        setError(body?.error ?? 'We could not create your account.');
        setSubmitting(false);
        return;
      }

      setSubmitting(false);
      setStep('done');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  function handlePassword(event: React.FormEvent): void {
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
    void createAccount();
  }

  if (step === 'verify') {
    return (
      <form onSubmit={handleVerify} noValidate className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl bg-primary-subtle px-3.5 py-3">
          <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-xs text-primary">
            Confirm the phone number on your Sunday Bible School record. We show your details only
            once it matches.
          </p>
        </div>

        <Field label="Phone number" required error={error ?? undefined}>
          <Input
            name="phone"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0803 000 0000"
            value={phone}
            onChange={(event) => {
              setPhone(formatPhone(event.target.value));
              setError(null);
            }}
          />
        </Field>

        <Button type="submit" fullWidth isLoading={isSubmitting}>
          {isSubmitting ? 'Checking' : 'Continue'}
        </Button>
      </form>
    );
  }

  if (step === 'confirm' && invited !== null) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-500">Is this you?</p>

        <dl className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {[
            ['Name', invited.fullName],
            ['Phone', formatPhone(invited.phone)],
            ['Email', invited.email],
            [
              'Class',
              invited.className === null
                ? 'Not assigned yet'
                : `${invited.className}${invited.position === null ? '' : ` · ${invited.position}`}`,
            ],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 px-3.5 py-2.5">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="min-w-0 truncate text-sm font-medium text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="space-y-2">
          <Button fullWidth onClick={() => setStep('password')}>
            Yes, that is me
          </Button>
          <Button variant="outline" fullWidth onClick={() => setStep('verify')}>
            No, go back
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'password') {
    return (
      <form onSubmit={handlePassword} noValidate className="space-y-4">
        <p className="text-sm text-slate-500">
          Choose a password. You will sign in with your phone number and this password.
        </p>

        <Field label="Password" required error={error ?? undefined}>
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
          {isSubmitting ? 'Creating account' : 'Create account'}
        </Button>
      </form>
    );
  }

  return (
    <div className="text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle text-success">
        <CheckCircle2 aria-hidden className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-900">Account ready</p>
      <p className="mt-1 text-sm text-slate-500">
        Sign in with {formatPhone(invited?.phone ?? phone)} and your new password.
      </p>
      <Link
        href="/login"
        className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        Sign in
      </Link>
    </div>
  );
}
