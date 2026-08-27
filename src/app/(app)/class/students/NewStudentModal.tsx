'use client';

import { useState } from 'react';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import type { CreateStudentInput } from '@/lib/data/repository';
import type { CategoryCode, Gender } from '@/lib/data/types';
import { formatPhone, isValidPhone } from '@/lib/domain/credentials';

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
}: NewStudentModalProps) {
  const [draft, setDraft] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  const minor = categoryCode === 'children' || categoryCode === 'teenagers';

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
        phone: nullable(draft.phone),
        email: nullable(draft.email),
        address: nullable(draft.address),
        occupation: minor ? null : nullable(draft.occupation),
        guardianName: minor ? nullable(draft.guardianName) : null,
        guardianPhone: minor ? nullable(draft.guardianPhone) : null,
      });
      setDraft(EMPTY);
      onClose();
    } catch {
      setError('Could not create that student');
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
            Create and enrol
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error === null ? null : <p className="text-sm text-danger">{error}</p>}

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
              onChange={(event) => setDraft({ ...draft, phone: formatPhone(event.target.value) })}
            />
          </Field>
          <Field label="Email" hint="Optional">
            <Input
              type="email"
              value={draft.email}
              onChange={(event) => setDraft({ ...draft, email: event.target.value })}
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
