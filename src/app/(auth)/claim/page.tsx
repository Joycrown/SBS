import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { AuthShell } from '@/components/layout/AuthShell';
import { ClaimFlow } from './ClaimFlow';

export const metadata = { title: 'Claim your account — SBS' };

const VALID_TOKEN = 'valid';

export default async function ClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  // No token means the visitor did not arrive from an invitation email.
  if (token !== VALID_TOKEN) {
    const reason =
      token === undefined
        ? 'Open the link in your invitation email to claim your account.'
        : 'This invitation link has expired or has already been used.';

    return (
      <AuthShell title="Invitation needed">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-subtle text-danger">
            <AlertTriangle aria-hidden className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm text-slate-600">{reason}</p>
          <p className="mt-2 text-xs text-slate-400">
            Ask the Sunday Bible School administrator to resend it.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Back to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Claim your account" description="Set up your sign-in details">
      <ClaimFlow />
    </AuthShell>
  );
}
