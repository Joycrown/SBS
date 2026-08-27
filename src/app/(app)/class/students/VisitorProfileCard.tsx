'use client';

import { useEffect, useState } from 'react';
import { Pencil, UserRoundPlus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui';
import type { UpdateVisitorInput, VisitorRecord } from '@/lib/data/repository';
import type { Gender } from '@/lib/data/types';
import { formatPhone, isValidPhone } from '@/lib/domain/credentials';

const HEARD_FROM_OPTIONS = [
  'Invited by a member',
  'Church announcement',
  'Neighbour',
  'Family member',
  'Passing by',
];

export interface VisitorProfileCardProps {
  record: VisitorRecord;
  onSave: (input: UpdateVisitorInput) => Promise<void>;
  onConvert: () => Promise<void>;
}

export function VisitorProfileCard({ record, onSave, onConvert }: VisitorProfileCardProps) {
  const { visitor } = record;
  const [isEditing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(visitor));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [isConverting, setConverting] = useState(false);

  useEffect(() => {
    setDraft(toDraft(visitor));
    setEditing(false);
    setError(null);
  }, [visitor]);

  async function handleSave(): Promise<void> {
    if (draft.fullName.trim() === '') {
      setError('Full name is required');
      return;
    }
    if (draft.phone !== '' && !isValidPhone(draft.phone)) {
      setError('Enter an 11-digit Nigerian phone number');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSave({
        fullName: draft.fullName.trim(),
        gender: draft.gender === '' ? null : draft.gender,
        phone: nullable(draft.phone),
        email: nullable(draft.email),
        address: nullable(draft.address),
        heardFrom: nullable(draft.heardFrom),
        invitedBy: nullable(draft.invitedBy),
      });
      setEditing(false);
    } catch {
      setError('Could not save those changes');
    } finally {
      setSaving(false);
    }
  }

  const fields: Array<[string, string]> = [
    ['Phone', visitor.phone ?? '—'],
    ['Email', visitor.email ?? '—'],
    ['Address', visitor.address ?? '—'],
    ['Gender', visitor.gender ?? '—'],
    ['First seen', visitor.firstSeenOn],
    ['Heard of SBS', visitor.heardFrom ?? '—'],
    ['Invited by', visitor.invitedBy ?? '—'],
  ];

  return (
    <Card>
      <CardHeader
        title={visitor.fullName}
        subtitle={`${record.attendedCount} of ${record.sessionsMarked} ${
          record.sessionsMarked === 1 ? 'Sunday' : 'Sundays'
        } attended`}
        action={
          isEditing ? undefined : (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden className="h-4 w-4" />
              Edit
            </Button>
          )
        }
      />

      {isEditing ? (
        <div className="space-y-3 p-4">
          {error === null ? null : <p className="text-sm text-danger">{error}</p>}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" required>
              <Input
                value={draft.fullName}
                onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}
              />
            </Field>
            <Field label="Gender">
              <Select
                value={draft.gender}
                onChange={(event) =>
                  setDraft({ ...draft, gender: event.target.value as Gender | '' })
                }
              >
                <option value="">Not given</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </Select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Phone">
              <Input
                inputMode="tel"
                value={draft.phone}
                onChange={(event) => setDraft({ ...draft, phone: formatPhone(event.target.value) })}
              />
            </Field>
            <Field label="Email">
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

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="How they heard of SBS">
              <Select
                value={draft.heardFrom}
                onChange={(event) => setDraft({ ...draft, heardFrom: event.target.value })}
              >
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
                value={draft.invitedBy}
                onChange={(event) => setDraft({ ...draft, invitedBy: event.target.value })}
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDraft(toDraft(visitor));
                setEditing(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" isLoading={isSaving} onClick={() => void handleSave()}>
              Save changes
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3 px-4 pt-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warning-subtle text-amber-600">
              <UserRoundPlus aria-hidden className="h-5 w-5" />
            </span>
            <Badge tone={record.isConvertible ? 'primary' : 'neutral'}>
              {record.isConvertible ? 'Ready to enrol' : 'Visitor'}
            </Badge>
          </div>

          <dl className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
            {fields.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="min-w-0 truncate text-sm font-medium text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="border-t border-slate-100 p-3">
            {record.isConvertible ? (
              <Button
                fullWidth
                isLoading={isConverting}
                onClick={() => {
                  setConverting(true);
                  void onConvert().finally(() => setConverting(false));
                }}
              >
                <UserRoundPlus aria-hidden className="h-4 w-4" />
                Enrol as a student
              </Button>
            ) : (
              <p className="text-xs text-slate-500">
                Enrolment is offered once a visitor has attended three Sundays.
              </p>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function toDraft(visitor: VisitorRecord['visitor']) {
  return {
    fullName: visitor.fullName,
    gender: (visitor.gender ?? '') as Gender | '',
    phone: visitor.phone ?? '',
    email: visitor.email ?? '',
    address: visitor.address ?? '',
    heardFrom: visitor.heardFrom ?? '',
    invitedBy: visitor.invitedBy ?? '',
  };
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
