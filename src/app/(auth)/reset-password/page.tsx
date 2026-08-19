import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { AuthShell } from '@/components/layout/AuthShell';
import { ResetRequestForm } from './ResetRequestForm';
import { SetPasswordForm } from './SetPasswordForm';

export const metadata = { title: 'Reset password — SBS' };

/** Demo tokens so every state is reachable without a mail server. */
const VALID_TOKEN = 'valid';
const EXPIRED_TOKENS = new Set(['expired', 'used']);

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  if (token === undefined) {
    return (
      <AuthShell title="Reset password" description="We will email you a link">
        <ResetRequestForm />
      </AuthShell>
    );
  }

  if (token !== VALID_TOKEN) {
    const reason = EXPIRED_TOKENS.has(token)
      ? 'This reset link has expired or has already been used.'
      : 'This reset link is not valid.';

    return (
      <AuthShell title="Link no longer valid">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-subtle text-danger">
            <AlertTriangle aria-hidden className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm text-slate-600">{reason}</p>
          <Link
            href="/reset-password"
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Request a new link
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" description="Then sign in with it">
      <SetPasswordForm />
    </AuthShell>
  );
}
