'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, Checkbox, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassWithContext, CreateWorkerInput } from '@/lib/data/repository';
import type { ClassPosition, Gender } from '@/lib/data/types';
import {
  formatPhone,
  isValidPhone,
  normalisePhone,
  suggestSurname,
  surnamePassword,
} from '@/lib/domain/credentials';
import { POSITION_LABEL } from '@/lib/domain/labels';
import { saveFailureMessage } from '@/lib/utils/errorMessage';

export interface NewWorkerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * Resolves to a message naming what clashed, or null on success. Returning the message rather
   * than throwing keeps an expected rejection — a phone already in use — out of the catch block,
   * where it would be reported as though something had broken.
   */
  onCreate: (input: CreateWorkerInput) => Promise<string | null>;
}

const EMPTY = {
  fullName: '',
  surname: '',
  /** True once the surname has been typed in, so the suggestion stops overwriting it. */
  surnameEdited: false,
  phone: '',
  email: '',
  gender: '' as Gender | '',
  isAlwaysRemote: false,
  classId: '',
  position: 'teacher' as ClassPosition,
  isAdmin: false,
};

/**
 * Adding one person, without a CSV. The same rules the import applies: DECISIONS.md makes phone the
 * login identifier, so phone and email are required and a duplicate phone is a hard error.
 */
export function NewWorkerModal({ isOpen, onClose, onCreate }: NewWorkerModalProps) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const [draft, setDraft] = useState(EMPTY);
  const [classes, setClasses] = useState<ClassWithContext[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  // Loaded once the modal opens rather than on mount: the list is only needed when it is shown.
  useEffect(() => {
    if (!isOpen || classes !== null) return;
    let cancelled = false;

    void (async () => {
      const year = await repository.getActiveSchoolYear().catch(() => null);
      if (year === null || cancelled) return;

      const rows = await repository.listClasses(year.id).catch(() => []);
      if (!cancelled) setClasses(rows);
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, classes, repository]);

  function close(): void {
    setDraft(EMPTY);
    setError(null);
    onClose();
  }

  async function handleSubmit(): Promise<void> {
    if (draft.fullName.trim() === '') {
      setError('Full name is required');
      return;
    }
    if (draft.phone.trim() === '') {
      setError('Phone is required for workforce — it is how they sign in');
      return;
    }
    if (!isValidPhone(draft.phone)) {
      setError('Enter an 11-digit Nigerian phone number');
      return;
    }

    const email = draft.email.trim();
    if (email === '') {
      setError('Email is required for workforce — the invitation is sent to it');
      return;
    }
    if (!email.includes('@') || email.startsWith('@') || email.endsWith('@')) {
      setError(`"${email}" is not a valid email`);
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const clash = await onCreate({
        fullName: draft.fullName.trim(),
        surname: draft.surname.trim() === '' ? null : draft.surname.trim(),
        phone: normalisePhone(draft.phone),
        email,
        gender: draft.gender === '' ? null : draft.gender,
        isAlwaysRemote: draft.isAlwaysRemote,
        // Position only means something with a class, so it is sent only alongside one.
        classId: draft.classId === '' ? null : draft.classId,
        position: draft.classId === '' ? null : draft.position,
        isAdmin: draft.isAdmin,
      });

      // A clash is the person's own input to fix, so it stays inline beside the fields. The form
      // stays open with what they typed intact.
      if (clash !== null) {
        setError(clash);
        return;
      }

      setDraft(EMPTY);
      onClose();
    } catch (failure) {
      // Anything unexpected is not theirs to fix, so it goes to a toast and the form stays open.
      notify('error', saveFailureMessage(failure, 'add that person'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="Add workforce member"
      description="They sign in with their phone and surname, and also receive an invitation by email"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={() => void handleSubmit()}>
            Add and invite
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error === null ? null : (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-subtle px-3.5 py-3"
          >
            <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <p className="text-sm text-danger">{error}</p>
          </div>
        )}

        <Field label="Full name" required>
          <Input
            name="fullName"
            value={draft.fullName}
            placeholder="Grace Adeyemi"
            onChange={(event) => {
              const fullName = event.target.value;
              // The surname is suggested from the name until it is edited, then left alone. Typing
              // the name usually fills it correctly; a surname-first name is corrected by hand.
              setDraft((current) => ({
                ...current,
                fullName,
                surname: current.surnameEdited ? current.surname : suggestSurname(fullName),
              }));
            }}
          />
        </Field>

        {/*
         * Asked rather than inferred. Taking the last word of the full name assumes given-name-first,
         * and "Ayoade Olaniyan" and "Olaniyan Ayoade" would otherwise get opposite passwords with no
         * way for the app to know which was right.
         */}
        <Field
          label="Surname"
          hint={
            surnamePassword(draft.surname) === null
              ? 'Leave blank to send an invitation instead of setting a password'
              : `Their password will be "${surnamePassword(draft.surname) ?? ''}" — tell them to change it after signing in`
          }
        >
          <Input
            name="surname"
            value={draft.surname}
            placeholder="Adeyemi"
            onChange={(event) =>
              setDraft({ ...draft, surname: event.target.value, surnameEdited: true })
            }
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone" required hint="Used to sign in">
            <Input
              inputMode="tel"
              value={draft.phone}
              placeholder="0803 000 0002"
              onChange={(event) => setDraft({ ...draft, phone: formatPhone(event.target.value) })}
            />
          </Field>
          <Field label="Gender">
            <Select
              value={draft.gender}
              onChange={(event) => setDraft({ ...draft, gender: event.target.value as Gender })}
            >
              <option value="">—</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </Select>
          </Field>
        </div>

        <Field label="Email" required hint="Where the invitation is sent">
          <Input
            type="email"
            value={draft.email}
            placeholder="grace.adeyemi@example.com"
            onChange={(event) => setDraft({ ...draft, email: event.target.value })}
          />
        </Field>

        {/* Optional: someone can be added now and placed later, which is the case when a file of
            names arrives before the classes are settled. */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Class" hint="Optional — can be assigned later">
            <Select
              value={draft.classId}
              disabled={classes === null}
              onChange={(event) => setDraft({ ...draft, classId: event.target.value })}
            >
              <option value="">Not assigned yet</option>
              {(classes ?? []).map((entry) => (
                <option key={entry.class.id} value={entry.class.id}>
                  {entry.class.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Position">
            <Select
              value={draft.position}
              disabled={draft.classId === ''}
              onChange={(event) =>
                setDraft({ ...draft, position: event.target.value as ClassPosition })
              }
            >
              {(['teacher', 'secretary'] as const).map((value) => (
                <option key={value} value={value}>
                  {POSITION_LABEL[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {/* A role beside the position rather than a third position: an admin may teach a class as
            well, or have no class at all, and a dropdown would make them choose. */}
        <Checkbox
          label="Make an admin — can mark workforce attendance"
          hint="Gives them the Workforce attendance screen for marking Thursday prep and Sunday teaching, alongside any class position. Nothing else — no students, classes or school year."
          checked={draft.isAdmin}
          onChange={(event) => setDraft({ ...draft, isAdmin: event.target.checked })}
        />

        <Checkbox
          label="Always remote"
          hint="Joins the Thursday prep class online, so pass requests do not apply"
          checked={draft.isAlwaysRemote}
          onChange={(event) => setDraft({ ...draft, isAlwaysRemote: event.target.checked })}
        />
      </div>
    </Modal>
  );
}
