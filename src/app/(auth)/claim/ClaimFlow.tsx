'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { Button, Field, Input, PasswordInput, PasswordRules } from '@/components/ui';
import {
  formatPhone,
  isValidPassword,
  isValidPhone,
  normalisePhone,
} from '@/lib/domain/credentials';

/** The invited record behind the demo token. Real lookup arrives with the backend. */
const INVITED = {
  phone: '08030000002',
  fullName: 'Grace Adeyemi',
  email: 'grace.adeyemi@sbs.example',
  className: 'Adults A',
  position: 'Teacher',
};

type Step = 'verify' | 'confirm' | 'password' | 'done';

export function ClaimFlow() {
  const [step, setStep] = useState<Step>('verify');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);

  function handleVerify(event: React.FormEvent): void {
    event.preventDefault();

    if (phone.trim() === '') {
      setError('Enter your phone number');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Enter an 11-digit Nigerian phone number');
      return;
    }
    if (normalisePhone(phone) !== INVITED.phone) {
      // Reveals nothing about the invited record on a mismatch.
      setError('That phone number does not match this invitation');
      return;
    }

    setError(null);
    setStep('confirm');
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
    setTimeout(() => {
      setSubmitting(false);
      setStep('done');
    }, 600);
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
            placeholder="0803 000 0002"
            value={phone}
            onChange={(event) => {
              setPhone(formatPhone(event.target.value));
              setError(null);
            }}
          />
        </Field>

        <Button type="submit" fullWidth>
          Continue
        </Button>

        <p className="text-center text-xs text-slate-400">Demo invitation: 0803 000 0002</p>
      </form>
    );
  }

  if (step === 'confirm') {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-500">Is this you?</p>

        <dl className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {[
            ['Name', INVITED.fullName],
            ['Phone', formatPhone(INVITED.phone)],
            ['Email', INVITED.email],
            ['Class', `${INVITED.className} · ${INVITED.position}`],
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
        Sign in with {formatPhone(INVITED.phone)} and your new password.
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
