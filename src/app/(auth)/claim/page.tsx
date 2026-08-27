import { AuthShell } from '@/components/layout/AuthShell';
import { ClaimFlow } from './ClaimFlow';

export const metadata = { title: 'Claim your account' };

export default function ClaimPage() {
  /*
   * No gate on a URL parameter. The invitation is proved inside the flow, which requires the phone
   * number on the invited person's own record and an outstanding invitation before it reveals
   * anything — see `findInvited` in /api/auth/claim. A token in the link would add no security,
   * since a forwarded link carries it too, and would lock out anyone whose mail client rewrote it.
   */
  return (
    <AuthShell title="Claim your account" description="Set up your sign-in details">
      <ClaimFlow />
    </AuthShell>
  );
}
