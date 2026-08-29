'use client';

import { useState } from 'react';
import { Button, DuplicateWarning, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import type { ContactMatch, CreateVisitorInput } from '@/lib/data/repository';
import type { Gender, Uuid } from '@/lib/data/types';
import { formatPhone, isValidPhone, normalisePhone } from '@/lib/domain/credentials';

const HEARD_FROM_OPTIONS = [
  'Invited by a member',
  'Church announcement',
  'Neighbour',
  'Family member',
  'Passing by',
];

export interface VisitorModalProps {
  isOpen: boolean;
  classId: Uuid;
  classSessionId: Uuid;
  onClose: () => void;
  onSave: (input: CreateVisitorInput) => Promise<void>;
  /** Anyone already holding these details, so a duplicate can be questioned before it is made. */
  onCheckDuplicates: (input: { phone: string | null; email: string | null }) => Promise<ContactMatch[]>;
}

export function VisitorModal({
  isOpen,
  classId,
  classSessionId,
  onClose,
  onSave,
  onCheckDuplicates,
}: VisitorModalProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [gender, setGender] = useState('');
  const [heardFrom, setHeardFrom] = useState('');
  const [invitedBy, setInvitedBy] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [matches, setMatches] = useState<ContactMatch[]>([]);
  /** Set once the warning has been shown, so the next press is the confirmation. */
  const [isConfirming, setConfirming] = useState(false);

  function reset(): void {
    setFullName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setGender('');
    setHeardFrom('');
    setInvitedBy('');
    setError(null);
    setPhoneError(null);
    setMatches([]);
    setConfirming(false);
  }

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (isSaving) return;

    if (fullName.trim() === '') {
      setError('Enter the visitor’s name');
      return;
    }
    // Every field but the name is optional, so a phone is only checked when given.
    if (phone.trim() !== '' && !isValidPhone(phone)) {
      setPhoneError('Enter an 11-digit Nigerian phone number');
      return;
    }

    // Normalised, so the same number is comparable against a student's or a worker's.
    const storedPhone = normalisePhone(phone).trim() === '' ? null : normalisePhone(phone);
    const storedEmail = email.trim() === '' ? null : email.trim();

    // Asked once. A second press with the same details answers the warning and saves.
    if (!isConfirming) {
      const found = await onCheckDuplicates({ phone: storedPhone, email: storedEmail });
      if (found.length > 0) {
        setMatches(found);
        setConfirming(true);
        return;
      }
    }

    setError(null);
    setPhoneError(null);
    setSaving(true);

    try {
      await onSave({
        classId,
        classSessionId,
        fullName: fullName.trim(),
        phone: storedPhone,
        email: storedEmail,
        address: address.trim() === '' ? null : address.trim(),
        gender: gender === '' ? null : (gender as Gender),
        heardFrom: heardFrom === '' ? null : heardFrom,
        invitedBy: invitedBy.trim() === '' ? null : invitedBy.trim(),
      });
      reset();
      onClose();
    } catch {
      setError('Could not save the visitor. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Add visitor"
      description="Only the name is required"
      footer={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              reset();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={(event) => void handleSubmit(event)}>
            {isConfirming ? 'Add anyway' : 'Save visitor'}
          </Button>
        </>
      }
    >
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-3">
        <DuplicateWarning matches={matches} noun="visitor" />

        <Field label="Full name" required error={error ?? undefined}>
          <Input
            name="fullName"
            value={fullName}
            placeholder="Titilayo Aluko"
            onChange={(event) => {
              setFullName(event.target.value);
              setError(null);
            }}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone" error={phoneError ?? undefined}>
            <Input
              name="phone"
              inputMode="tel"
              value={phone}
              placeholder="0803 000 0000"
              onChange={(event) => {
                setPhone(formatPhone(event.target.value));
                setPhoneError(null);
                // The warning answered was about the old number, so it is retracted.
                setMatches([]);
                setConfirming(false);
              }}
            />
          </Field>

          <Field label="Gender">
            <Select value={gender} onChange={(event) => setGender(event.target.value)}>
              <option value="">Not given</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </Select>
          </Field>
        </div>

        <Field label="Email">
          <Input
            name="email"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setMatches([]);
              setConfirming(false);
            }}
          />
        </Field>

        <Field label="Address">
          <Textarea
            name="address"
            rows={2}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="How they heard of SBS">
            <Select value={heardFrom} onChange={(event) => setHeardFrom(event.target.value)}>
              <option value="">Not given</option>
              {HEARD_FROM_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Invited by">
            <Input
              name="invitedBy"
              value={invitedBy}
              onChange={(event) => setInvitedBy(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
