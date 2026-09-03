'use client';

import { useState } from 'react';
import { Button, DuplicateWarning, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import type { ContactMatch, CreateStudentInput, NameMatch } from '@/lib/data/repository';
import type { CategoryCode, Gender } from '@/lib/data/types';
import { formatPhone, isValidPhone, normalisePhone } from '@/lib/domain/credentials';
import { saveFailureMessage } from '@/lib/utils/errorMessage';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export interface NewStudentModalProps {
  isOpen: boolean;
  categoryCode: CategoryCode;
  className: string;
  onClose: () => void;
  onCreate: (input: CreateStudentInput) => Promise<void>;
  /** Anyone already holding these details, so a duplicate can be questioned before it is made. */
  onCheckDuplicates: (input: { phone: string | null; email: string | null }) => Promise<ContactMatch[]>;
  /**
   * The enrolled student already holding this name, across every class.
   *
   * Separate from the contact check because the outcome differs: this one refuses the save rather
   * than asking about it.
   */
  onCheckName: (fullName: string) => Promise<NameMatch | null>;
}

const EMPTY = {
  fullName: '',
  gender: '' as Gender | '',
  dobDay: '',
  dobMonth: '',
  dobYear: '',
  phone: '',
  email: '',
  address: '',
  occupation: '',
  guardianName: '',
  guardianPhone: '',
};

export function NewStudentModal({
  isOpen,
  categoryCode,
  className,
  onClose,
  onCreate,
  onCheckDuplicates,
  onCheckName,
}: NewStudentModalProps) {
  const [draft, setDraft] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [matches, setMatches] = useState<ContactMatch[]>([]);
  /** Set once the warning has been shown, so the next press is the confirmation. */
  const [isConfirming, setConfirming] = useState(false);

  const minor = categoryCode === 'children' || categoryCode === 'teenagers';

  /**
   * Editing a contact detail retracts the warning it produced: the answer given was about the old
   * value, and letting it stand would save a number nobody had checked.
   */
  function editContact(patch: Partial<typeof EMPTY>): void {
    setDraft({ ...draft, ...patch });
    setMatches([]);
    setConfirming(false);
  }

  function close(): void {
    setDraft(EMPTY);
    setError(null);
    setMatches([]);
    setConfirming(false);
    onClose();
  }

  async function handleSubmit(): Promise<void> {
    if (draft.fullName.trim() === '') {
      setError('Full name is required');
      return;
    }
    if (draft.gender === '') {
      setError('Choose a gender');
      return;
    }
    if (minor && draft.dobYear.trim() === '') {
      setError('Children and teenagers need a full date of birth');
      return;
    }
    if (minor && draft.guardianName.trim() === '') {
      setError('Children and teenagers need a guardian name');
      return;
    }
    if (draft.phone !== '' && !isValidPhone(draft.phone)) {
      setError('Enter an 11-digit Nigerian phone number');
      return;
    }

    const phone = storedPhone(draft.phone);
    const email = nullable(draft.email);

    /*
     * The name is checked first, and refused rather than questioned.
     *
     * Unlike a repeated phone, this is not a second press away from being accepted: a teacher sees
     * only their own class, so the student they are about to duplicate is invisible to them, and
     * "add anyway" would produce exactly the split record this prevents. The database refuses it
     * too — this exists so the reason arrives before the save rather than after.
     */
    const nameHolder = await onCheckName(draft.fullName);
    if (nameHolder !== null) {
      setError(
        `${nameHolder.fullName} is already a student in ${nameHolder.className}. If this is the same person, ask the Super Admin to move them rather than adding them again.`,
      );
      return;
    }

    // Asked once. A second press with the same details is the answer to the warning, so it saves.
    if (!isConfirming) {
      const found = await onCheckDuplicates({ phone, email });
      if (found.length > 0) {
        setMatches(found);
        setConfirming(true);
        return;
      }
    }

    setError(null);
    setSaving(true);
    try {
      await onCreate({
        fullName: draft.fullName.trim(),
        gender: draft.gender,
        categoryCode,
        dobDay: draft.dobDay === '' ? null : Number(draft.dobDay),
        dobMonth: draft.dobMonth === '' ? null : Number(draft.dobMonth),
        dobYear: draft.dobYear === '' ? null : Number(draft.dobYear),
        // Normalised, not as typed: formatPhone adds spaces for readability while typing, and
        // storing those would make the same number unmatchable against a worker's.
        phone,
        email,
        address: nullable(draft.address),
        occupation: minor ? null : nullable(draft.occupation),
        guardianName: minor ? nullable(draft.guardianName) : null,
        guardianPhone: minor ? storedPhone(draft.guardianPhone) : null,
      });
      setDraft(EMPTY);
      onClose();
    } catch (failure) {
      // The repository's errors are already worded for a workforce member — "That phone number is
      // already in use", not a constraint name. Swallowing them left every failure looking the
      // same and gave nobody anything to act on.
      setError(saveFailureMessage(failure, 'create that student'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="Add student"
      description={`A new profile enrolled into ${className}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={() => void handleSubmit()}>
            {isConfirming ? 'Add anyway' : 'Create and enrol'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error === null ? null : <p className="text-sm text-danger">{error}</p>}

        <DuplicateWarning matches={matches} noun="student" />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" required>
            <Input
              name="fullName"
              value={draft.fullName}
              placeholder="Adebayo Okafor"
              onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}
            />
          </Field>
          <Field label="Gender" required>
            <Select
              value={draft.gender}
              onChange={(event) => setDraft({ ...draft, gender: event.target.value as Gender })}
            >
              <option value="">Select</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Day of birth">
            <Input
              inputMode="numeric"
              value={draft.dobDay}
              onChange={(event) => setDraft({ ...draft, dobDay: event.target.value })}
            />
          </Field>
          <Field label="Month of birth">
            <Select
              value={draft.dobMonth}
              onChange={(event) => setDraft({ ...draft, dobMonth: event.target.value })}
            >
              <option value="">—</option>
              {MONTHS.map((month, index) => (
                <option key={month} value={index + 1}>
                  {month}
                </option>
              ))}
            </Select>
          </Field>
          {minor ? (
            <Field label="Year of birth" required>
              <Input
                inputMode="numeric"
                value={draft.dobYear}
                placeholder="2016"
                onChange={(event) => setDraft({ ...draft, dobYear: event.target.value })}
              />
            </Field>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone" hint="Optional">
            <Input
              inputMode="tel"
              value={draft.phone}
              onChange={(event) => editContact({ phone: formatPhone(event.target.value) })}
            />
          </Field>
          <Field label="Email" hint="Optional">
            <Input
              type="email"
              value={draft.email}
              onChange={(event) => editContact({ email: event.target.value })}
            />
          </Field>
        </div>

        <Field label="Address">
          <Textarea
            rows={2}
            value={draft.address}
            onChange={(event) => setDraft({ ...draft, address: event.target.value })}
          />
        </Field>

        {minor ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Guardian name" required>
              <Input
                value={draft.guardianName}
                onChange={(event) => setDraft({ ...draft, guardianName: event.target.value })}
              />
            </Field>
            <Field label="Guardian phone">
              <Input
                inputMode="tel"
                value={draft.guardianPhone}
                onChange={(event) =>
                  setDraft({ ...draft, guardianPhone: formatPhone(event.target.value) })
                }
              />
            </Field>
          </div>
        ) : (
          <Field label="Occupation">
            <Input
              value={draft.occupation}
              onChange={(event) => setDraft({ ...draft, occupation: event.target.value })}
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * A phone as it should be stored: digits only, or null.
 *
 * Checked after normalising, not before. Text with no digits in it normalises to an empty string,
 * and storing that would put a value in the column that is not a number and not absent either.
 */
function storedPhone(value: string): string | null {
  return nullable(normalisePhone(value));
}
