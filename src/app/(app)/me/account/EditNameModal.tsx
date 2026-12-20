'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, Modal, useToast } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { Profile, Uuid } from '@/lib/data/types';
import { saveFailureMessage } from '@/lib/utils/errorMessage';

export interface EditNameTarget {
  profileId: Uuid;
  fullName: string;
  surname: string | null;
}

/**
 * Corrects a name: someone's own, from their Account page, or anyone's, from a Super Admin's
 * Workforce card. The same two fields either way, so a name is spelt the same wherever it was fixed.
 */
export function EditNameModal({
  target,
  isSelf,
  onClose,
  onSaved,
}: {
  target: EditNameTarget | null;
  /** Their own name, which changes how the dialog speaks to them. */
  isSelf: boolean;
  onClose: () => void;
  onSaved: (profile: Profile) => Promise<void> | void;
}) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const [fullName, setFullName] = useState('');
  const [surname, setSurname] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSaving, setSaving] = useState(false);

  // Fresh for each person opened, so one worker's draft never carries into the next.
  useEffect(() => {
    setFullName(target?.fullName ?? '');
    setSurname(target?.surname ?? '');
    setError(undefined);
  }, [target]);

  if (target === null) return null;

  async function save(current: EditNameTarget): Promise<void> {
    setSaving(true);
    setError(undefined);

    try {
      const saved = await repository.updateProfileName(current.profileId, {
        fullName,
        surname: surname.trim() === '' ? null : surname,
      });
      notify(
        'success',
        isSelf ? 'Your name has been updated' : `Name changed to ${saved.fullName}`,
      );
      await onSaved(saved);
      onClose();
    } catch (cause) {
      setError(saveFailureMessage(cause, 'save the name'));
    } finally {
      setSaving(false);
    }
  }

  // A surname that is not one of the words of the full name cannot pick out a first name for letters.
  const words = fullName.trim().toLowerCase().split(/\s+/);
  const surnameMissing =
    surname.trim() !== '' && !words.includes(surname.trim().toLowerCase().replace(/\s+/g, ' '));

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={isSelf ? 'Edit your name' : 'Edit name'}
      description={
        isSelf
          ? 'How your name appears across the app and in letters to you.'
          : `How ${target.fullName}'s name appears across the app and in letters to them.`
      }
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            size="sm"
            isLoading={isSaving}
            disabled={fullName.trim() === ''}
            onClick={() => void save(target)}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Full name" required error={error}>
          <Input
            name="fullName"
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        </Field>
        <Field
          label="Surname"
          hint={
            surnameMissing
              ? 'This is not one of the words in the full name, so letters will use the full name.'
              : 'One of the words above. Letters use it to find the first name to greet.'
          }
        >
          <Input
            name="surname"
            autoComplete="family-name"
            value={surname}
            onChange={(event) => setSurname(event.target.value)}
          />
        </Field>
        <p className="text-xs text-slate-500">
          {isSelf ? 'Your password does not change.' : 'Their password does not change.'}
        </p>
      </div>
    </Modal>
  );
}
