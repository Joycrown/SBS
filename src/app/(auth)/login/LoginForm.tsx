'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import { Button, Field, Input, PasswordInput } from '@/components/ui';
import { attemptSignIn, DEMO_ACCOUNTS } from '@/lib/auth/mockSession';
import { formatPhone, SIGN_IN_MESSAGES, validateSignIn } from '@/lib/domain/credentials';
import { landingHref } from '@/lib/domain/navigation';

const PERSONA_AUDIENCE = {
  super_admin: { roles: ['super_admin'] as const, hasClassAssignment: false },
  teacher: { roles: ['workforce'] as const, hasClassAssignment: true },
  unassigned_worker: { roles: ['workforce'] as const, hasClassAssignment: false },
};

export function LoginForm() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);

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

    const persona = attemptSignIn(phone);
    if (persona === null) {
      // Deliberately generic: never reveal whether the phone number belongs to an account.
      setAuthError('That phone number and password do not match');
      setSubmitting(false);
      return;
    }

    router.push(landingHref(PERSONA_AUDIENCE[persona]));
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
          placeholder="0803 000 0001"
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

      <div className="rounded-xl border border-dashed border-warning/60 bg-warning-subtle p-3">
        <p className="text-xs font-semibold text-amber-800">Demo sign-in</p>
        <p className="mt-0.5 text-xs text-amber-700">
          Any password works. The phone number chooses the role.
        </p>
        <ul className="mt-2 space-y-1">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.phone}>
              <button
                type="button"
                onClick={() => {
                  setPhone(account.phone);
                  setPassword('sbs2026demo');
                  setFieldError(null);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="font-mono">{account.phone}</span>
                <span className="text-amber-600">{account.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </form>
  );
}
