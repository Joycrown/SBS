'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRightLeft, ClipboardList, Pencil, UserMinus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui';
import type { UpdateStudentInput } from '@/lib/data/repository';
import type { CategoryCode, Student } from '@/lib/data/types';
import { formatPhone, isValidPhone } from '@/lib/domain/credentials';
import { cn } from '@/lib/utils/cn';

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

function isMinor(code: CategoryCode): boolean {
  return code === 'children' || code === 'teenagers';
}

export interface StudentProfileCardProps {
  student: Student;
  categoryCode: CategoryCode;
  attendedCount: number;
  onSave: (input: UpdateStudentInput) => Promise<void>;
  onRemove: () => void;
  /**
   * Set by Super Admin surfaces to move the student into another class. Omitted for class workforce,
   * who see only their own class and so have nowhere to move anyone.
   */
  onMove?: () => void;
  /**
   * Set by Super Admin surfaces to link on to the full profile, where any Sunday's register entry
   * can be corrected. Omitted for class workforce, who have no such route.
   */
  fullProfileHref?: string;
}

/**
 * Class workforce may correct every profile field. Register scores are not editable here —
 * DECISIONS.md reserves those for Super Admin, who reaches them via `fullProfileHref`.
 */
export function StudentProfileCard({
  student,
  categoryCode,
  attendedCount,
  onSave,
  onRemove,
  onMove,
  fullProfileHref,
}: StudentProfileCardProps) {
  const [isEditing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => toDraft(student));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(toDraft(student));
    setEditing(false);
    setError(null);
  }, [student]);

  const minor = isMinor(categoryCode);

  async function handleSave(): Promise<void> {
    if (draft.fullName.trim() === '') {
      setError('Full name is required');
      return;
    }
    if (draft.phone !== '' && !isValidPhone(draft.phone)) {
      setError('Enter an 11-digit Nigerian phone number');
      return;
    }
    if (draft.guardianPhone !== '' && !isValidPhone(draft.guardianPhone)) {
      setError('Enter a valid guardian phone number');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSave({
        fullName: draft.fullName.trim(),
        gender: draft.gender,
        dobDay: draft.dobDay === '' ? null : Number(draft.dobDay),
        dobMonth: draft.dobMonth === '' ? null : Number(draft.dobMonth),
        dobYear: draft.dobYear === '' ? null : Number(draft.dobYear),
        phone: blankToNull(draft.phone),
        email: blankToNull(draft.email),
        address: blankToNull(draft.address),
        occupation: minor ? null : blankToNull(draft.occupation),
        guardianName: minor ? blankToNull(draft.guardianName) : null,
        guardianPhone: minor ? blankToNull(draft.guardianPhone) : null,
      });
      setEditing(false);
    } catch {
      setError('Could not save those changes');
    } finally {
      setSaving(false);
    }
  }

  const birthday =
    student.dobDay === null || student.dobMonth === null
      ? '—'
      : `${student.dobDay} ${MONTHS[student.dobMonth - 1] ?? ''}${
          student.dobYear === null ? '' : ` ${student.dobYear}`
        }`;

  const fields: Array<[string, string]> = [
    ['Student code', student.studentCode],
    ['Gender', student.gender],
    ['Date of birth', birthday],
    ['Phone', student.phone ?? '—'],
    ['Email', student.email ?? '—'],
    ['Address', student.address ?? '—'],
    ...(minor
      ? ([
          ['Guardian', student.guardianName ?? '—'],
          ['Guardian phone', student.guardianPhone ?? '—'],
        ] as Array<[string, string]>)
      : ([['Occupation', student.occupation ?? '—']] as Array<[string, string]>)),
  ];

  return (
    <Card>
      <CardHeader
        title={student.fullName}
        subtitle={`${attendedCount} ${attendedCount === 1 ? 'Sunday' : 'Sundays'} attended`}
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
                  setDraft({ ...draft, gender: event.target.value as Student['gender'] })
                }
              >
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
                  onChange={(event) => setDraft({ ...draft, dobYear: event.target.value })}
                />
              </Field>
            ) : null}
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

          {minor ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Guardian name">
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

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDraft(toDraft(student));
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
            <Avatar fullName={student.fullName} />
            <Badge tone={student.isActive ? 'success' : 'neutral'}>
              {student.isActive ? 'Enrolled' : 'Inactive'}
            </Badge>
          </div>

          <dl className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
            {fields.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd
                  className={cn(
                    'min-w-0 truncate text-sm font-medium text-slate-900',
                    // Codes, emails and addresses must render exactly as stored.
                    label === 'Gender' && 'capitalize',
                  )}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="space-y-2 border-t border-slate-100 p-3">
            {fullProfileHref === undefined ? (
              <p className="text-xs text-slate-500">
                Register scores are corrected by the Super Admin.
              </p>
            ) : (
              <Link
                href={fullProfileHref as Parameters<typeof Link>[0]['href']}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 text-sm font-medium text-primary hover:border-primary hover:bg-primary-subtle"
              >
                <ClipboardList aria-hidden className="h-4 w-4" />
                Open full profile &amp; register history
              </Link>
            )}
            {onMove === undefined ? null : (
              <Button variant="outline" fullWidth onClick={onMove}>
                <ArrowRightLeft aria-hidden className="h-4 w-4" />
                Move to another class
              </Button>
            )}
            <Button variant="danger" fullWidth onClick={onRemove}>
              <UserMinus aria-hidden className="h-4 w-4" />
              Remove from class
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

function toDraft(student: Student) {
  return {
    fullName: student.fullName,
    gender: student.gender,
    dobDay: student.dobDay === null ? '' : String(student.dobDay),
    dobMonth: student.dobMonth === null ? '' : String(student.dobMonth),
    dobYear: student.dobYear === null ? '' : String(student.dobYear),
    phone: student.phone ?? '',
    email: student.email ?? '',
    address: student.address ?? '',
    occupation: student.occupation ?? '',
    guardianName: student.guardianName ?? '',
    guardianPhone: student.guardianPhone ?? '',
  };
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
