'use client';

import { useEffect, useState } from 'react';
import { AuthShell } from '@/components/layout/AuthShell';
import { Spinner } from '@/components/ui';
import { ResetRequestForm } from './ResetRequestForm';
import { SetPasswordForm } from './SetPasswordForm';

/**
 * Decides which half of the reset to show.
 *
 * Supabase returns from a recovery link with everything in the URL fragment —
 * `#access_token=…&type=recovery` — and a fragment is never sent to the server. Deciding this on
 * the server therefore always chose the request form, which is why a valid link asked for a phone
 * number instead of a new password.
 */
export function ResetPasswordScreen() {
  const [isRecovery, setRecovery] = useState<boolean | null>(null);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);

    // `code` covers the PKCE flow, which puts its parameter in the query rather than the fragment.
    setRecovery(
      fragment.get('type') === 'recovery' ||
        fragment.has('access_token') ||
        query.get('type') === 'recovery' ||
        query.has('code'),
    );
  }, []);

  // Briefly, before the fragment has been read. Showing either form here would flash the wrong one.
  if (isRecovery === null) {
    return (
      <AuthShell title="Reset password">
        <div className="flex justify-center py-6">
          <Spinner label="Checking your link" />
        </div>
      </AuthShell>
    );
  }

  if (isRecovery) {
    return (
      <AuthShell title="Choose a new password" description="Then sign in with it">
        <SetPasswordForm />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Reset password" description="We will email you a link">
      <ResetRequestForm />
    </AuthShell>
  );
}
