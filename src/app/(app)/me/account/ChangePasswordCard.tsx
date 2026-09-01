'use client';

import { useState } from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  Field,
  PasswordInput,
  PasswordRules,
  useToast,
} from '@/components/ui';
import { isValidPassword } from '@/lib/domain/credentials';
import { browserClient } from '@/lib/supabase/clients';
import { errorMessage } from '@/lib/utils/errorMessage';

/**
 * Changing your own password while signed in.
 *
 * The counterpart to an account created with the surname as its password: every worker starts with a
 * password somebody else chose and knows, so there has to be somewhere to replace it that does not
 * involve losing access and asking for a reset link.
 *
 * The current password is asked for, and checked by signing in with it, because `updateUser` does
 * not require it. Without that, an unattended signed-in phone is enough for a bystander to lock the
 * owner out of their own account.
 */
export function ChangePasswordCard({ phone }: { phone: string }) {
  const { notify } = useToast();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [isDone, setDone] = useState(false);

  async function save(): Promise<void> {
    const client = browserClient();

    /*
     * The current password is verified by using it, since Supabase has no "check this password"
     * call. Done with a sign-in against the same account, which returns a session rather than
     * disturbing the one in use — the tokens are discarded and the existing session carries on.
     */
    const { data: session } = await client.auth.getSession();
    const email = session.session?.user.email;

    if (email === undefined) {
      setError('You are not signed in. Sign in again and try once more.');
      setSaving(false);
      return;
    }

    const check = await client.auth.signInWithPassword({ email, password: current });
    if (check.error !== null) {
      setError('That is not your current password.');
      setSaving(false);
      return;
    }

    const { error: failure } = await client.auth.updateUser({ password: next });
    if (failure !== null) {
      // Supabase's own wording is written for people — "New password should be different from the
      // old password" — so it is shown, filtered in case a given message is not.
      setError(errorMessage(failure, 'Could not change your password. Try again.'));
      setSaving(false);
      return;
    }

    setCurrent('');
    setNext('');
    setConfirmation('');
    setSaving(false);
    setDone(true);
    notify('success', 'Your password has been changed');
  }

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    if (isSaving) return;

    if (current === '') {
      setError('Enter your current password');
      return;
    }
    if (!isValidPassword(next)) {
      setError('Your new password does not meet the rules below');
      return;
    }
    if (next === confirmation) {
      setError(null);
      setSaving(true);
      void save();
      return;
    }

    setError('Both new passwords must match');
  }

  if (isDone) {
    return (
      <Card className="p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle text-success">
          <CheckCircle2 aria-hidden className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-900">Password changed</p>
        <p className="mt-1 text-sm text-slate-500">
          Use it next time you sign in with {phone}. This one is yours alone — nobody else knows it.
        </p>
        <Button variant="outline" className="mt-5" onClick={() => setDone(false)}>
          Change it again
        </Button>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Change your password"
        subtitle="Your account started with your surname as its password"
      />
      <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4 pt-0">
        <Field
          label="Current password"
          required
          hint="Your surname, if you have not changed it yet"
        >
          <PasswordInput
            name="current"
            autoComplete="current-password"
            value={current}
            onChange={(event) => {
              setCurrent(event.target.value);
              setError(null);
            }}
          />
        </Field>

        <Field label="New password" required error={error ?? undefined}>
          <PasswordInput
            name="next"
            autoComplete="new-password"
            value={next}
            onChange={(event) => {
              setNext(event.target.value);
              setError(null);
            }}
          />
        </Field>

        <PasswordRules value={next} />

        <Field label="Confirm new password" required>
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

        <Button type="submit" fullWidth isLoading={isSaving}>
          <KeyRound aria-hidden className="h-4 w-4" />
          {isSaving ? 'Saving' : 'Change password'}
        </Button>
      </form>
    </Card>
  );
}
