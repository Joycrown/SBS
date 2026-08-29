'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button, Field, PasswordInput, PasswordRules, Spinner } from '@/components/ui';
import { isValidPassword } from '@/lib/domain/credentials';
import { browserClient } from '@/lib/supabase/clients';
import { errorMessage } from '@/lib/utils/errorMessage';

type State = 'checking' | 'ready' | 'invalid' | 'done';

/**
 * Sets a new password from a recovery link.
 *
 * Supabase puts the recovery tokens in the URL fragment, which never reaches the server, so the
 * link can only be validated here in the browser. The client exchanges the fragment for a session
 * on load; if there is no session, the link was never valid or has already been used.
 */
export function SetPasswordForm() {
  const [state, setState] = useState<State>('checking');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);
  /** Held from the link until the password is saved, so a lost session can be re-established. */
  const recoveryTokens = useRef<{ accessToken: string; refreshToken: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const client = browserClient();

      /*
       * The tokens are taken from the fragment by hand.
       *
       * `@supabase/ssr` hardcodes `flowType: "pkce"` after spreading the caller's options, so it
       * cannot be turned off. A PKCE client looks for `?code=` in the query and ignores fragment
       * tokens entirely — but a recovery link from `generateLink` is an implicit-flow link, which
       * puts `access_token` and `refresh_token` in the fragment. So `detectSessionInUrl` was on,
       * the fragment was right, and no session was ever created: the link looked expired when it
       * was perfectly good.
       *
       * setSession stores them the same way any other sign-in would, so updateUser below is
       * authenticated as the person the link was sent to.
       */
      const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const accessToken = fragment.get('access_token');
      const refreshToken = fragment.get('refresh_token');

      if (accessToken !== null && refreshToken !== null) {
        /*
         * Kept until the password is actually saved.
         *
         * The recovery token is single-use: presenting it starts a session and spends the link. If
         * setSession succeeded and the page were then reloaded — or the tokens cleared from the URL
         * before the new password was stored — the link would be gone with the old password still
         * in place, and the account locked out of both. Holding them here means `save` can retry
         * with the same token rather than depending on a session that may have been dropped.
         */
        recoveryTokens.current = { accessToken, refreshToken };

        const { error: failure } = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (cancelled) return;
        if (failure === null) {
          // Clears the tokens from the address bar once they are held, so a shared or bookmarked
          // URL no longer carries a working credential.
          window.history.replaceState(null, '', window.location.pathname);
          setState('ready');
          return;
        }
      }

      // No tokens in the fragment, or they were refused: expired, already used, or opened without
      // a link. An existing session still counts — someone signed in may change their password.
      const { data } = await client.auth.getSession();
      if (cancelled) return;

      setState(data.session === null ? 'invalid' : 'ready');
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  async function save(): Promise<void> {
    const client = browserClient();
    let { error: failure } = await client.auth.updateUser({ password });

    /*
     * One retry, re-establishing the session from the tokens held above.
     *
     * The session can be gone by the time this runs — the access token lasts an hour, another tab
     * may have signed out, or the SDK may have dropped it. Without this the update fails, the
     * recovery link has already been spent, and the account is left with neither the old password
     * nor a new one. Retrying costs nothing when the session is healthy.
     */
    if (failure !== null && recoveryTokens.current !== null) {
      const { error: restoreFailure } = await client.auth.setSession({
        access_token: recoveryTokens.current.accessToken,
        refresh_token: recoveryTokens.current.refreshToken,
      });

      if (restoreFailure === null) {
        ({ error: failure } = await client.auth.updateUser({ password }));
      }
    }

    if (failure !== null) {
      // Supabase's auth messages are written for people — "New password should be different from
      // the old password" — so they are worth showing, filtered in case one is not.
      setError(errorMessage(failure, 'Could not set your password. Try again.'));
      setSubmitting(false);
      return;
    }

    // Signed out deliberately: the next sign-in should use the new password. The tokens are dropped
    // only now, once the password is definitely stored.
    recoveryTokens.current = null;
    await client.auth.signOut();
    setSubmitting(false);
    setState('done');
  }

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
    void save();
  }

  if (state === 'checking') {
    return (
      <div className="flex justify-center py-6">
        <Spinner label="Checking your link" />
      </div>
    );
  }

  if (state === 'invalid') {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-subtle text-danger">
          <AlertTriangle aria-hidden className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm text-slate-600">
          This reset link is no longer valid. It may have expired or already been used.
        </p>
        <Link
          href="/reset-password"
          className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          Request a new link
        </Link>
      </div>
    );
  }

  if (state === 'done') {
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
