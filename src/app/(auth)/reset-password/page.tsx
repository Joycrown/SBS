import { AuthShell } from '@/components/layout/AuthShell';
import { ResetRequestForm } from './ResetRequestForm';
import { SetPasswordForm } from './SetPasswordForm';

export const metadata = { title: 'Reset password' };

/**
 * One route for both halves of the reset.
 *
 * A recovery link arrives with its tokens in the URL fragment, which is never sent to the server, so
 * the page cannot tell the two cases apart here. `?type=recovery` in the query is what Supabase adds
 * to the redirect, and the form itself confirms the link is real before offering the fields.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; code?: string }>;
}) {
  const { type, code } = await searchParams;
  const isRecovery = type === 'recovery' || code !== undefined;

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
