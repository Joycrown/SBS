'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Field, Input, Modal, useToast } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { InvitationRow } from '@/lib/data/repository';
import { changeWorkerEmail } from '@/lib/auth/workerEmail';
import { invitationState, needsResend } from '@/lib/domain/invitations';
import { resendInvitation, type ResendTarget } from './resendInvitation';

export interface ChangeEmailTarget extends ResendTarget {
  email: string;
  /** Whether they have yet to sign in, which is when sending the invitation again makes sense. */
  canResend: boolean;
}

/** The person behind an invitation, ready for either a resend or an address change. */
export function targetForInvitation(row: InvitationRow): ChangeEmailTarget {
  return {
    profileId: row.profile.id,
    fullName: row.profile.fullName,
    email: row.profile.email,
    invitationId: row.invitation.id,
    hasSignIn: row.profile.authUserId !== null,
    canResend: needsResend(invitationState(row.invitation)),
  };
}

/**
 * Corrects the address an invitation went to, and offers to send it again there.
 *
 * The resend is ticked by default for anyone who has not got in: a wrong address is almost always
 * found because the invitation never arrived, and correcting it without resending leaves the same
 * person still waiting.
 */
export function ChangeEmailModal({
  target,
  onClose,
  onSaved,
}: {
  target: ChangeEmailTarget | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const [email, setEmail] = useState('');
  const [shouldResend, setShouldResend] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setSaving] = useState(false);

  // Fresh for each person opened, so one worker's draft never carries into the next.
  useEffect(() => {
    setEmail(target?.email ?? '');
    setShouldResend(target?.canResend ?? false);
    setError(undefined);
  }, [target]);

  if (target === null) return null;

  async function save(current: ChangeEmailTarget): Promise<void> {
    setSaving(true);
    setError(undefined);

    try {
      const changed = await changeWorkerEmail(current.profileId, email);
      if (!changed.ok) {
        setError(changed.error);
        return;
      }

      if (shouldResend && current.canResend) {
        const outcome = await resendInvitation(repository, current);
        notify(
          outcome.tone,
          outcome.tone === 'success'
            ? `Email changed to ${changed.email}. ${outcome.message}`
            : `Email changed to ${changed.email}, but ${outcome.message.charAt(0).toLowerCase()}${outcome.message.slice(1)}`,
        );
      } else {
        notify('success', `${current.fullName}'s email is now ${changed.email}.`);
      }

      await onSaved();
      onClose();
    } catch {
      setError('The email address could not be changed. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Change email address"
      description={`Where ${target.fullName}'s invitation and letters are sent.`}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            size="sm"
            isLoading={isSaving}
            disabled={email.trim() === ''}
            onClick={() => void save(target)}
          >
            {shouldResend && target.canResend ? 'Save and resend' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        <Field label="Email address" required error={error}>
          <Input
            type="email"
            name="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <p className="text-xs text-slate-500">
          Their sign-in moves to the new address too, so they keep signing in with the same phone
          number and password.
        </p>
        {target.canResend ? (
          <Checkbox
            label="Send the invitation again, to the new address"
            hint="They have not signed in yet, so the first one may never have reached them."
            checked={shouldResend}
            onChange={(event) => setShouldResend(event.target.checked)}
          />
        ) : null}
      </div>
    </Modal>
  );
}
