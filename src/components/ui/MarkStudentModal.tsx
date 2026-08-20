'use client';

import { useEffect, useState } from 'react';
import { UserRoundPlus } from 'lucide-react';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { ChipGroup, type ChipOption } from './ChipGroup';
import { Modal } from './Modal';
import { Stepper } from './Stepper';
import type { AttendanceStatus } from '@/lib/data/types';
import {
  applyAttendance,
  applyClasswork,
  applyParticipation,
  rowScore,
  scoresLocked,
  type RegisterRowState,
} from '@/lib/domain/register';
import { MAX_CLASSWORK, MAX_PARTICIPATION, MAX_SESSION_SCORE } from '@/lib/domain/scoring';

const ATTENDANCE_OPTIONS: ReadonlyArray<ChipOption<AttendanceStatus>> = [
  { value: 'present', label: 'Present', tone: 'success' },
  { value: 'late', label: 'Late', tone: 'warning' },
  { value: 'absent', label: 'Absent', tone: 'danger' },
];

export interface MarkTarget {
  id: string;
  fullName: string;
  subtitle: string;
  isVisitor: boolean;
  isConvertible: boolean;
  row: RegisterRowState;
}

export interface MarkStudentModalProps {
  target: MarkTarget | null;
  onClose: () => void;
  onSubmit: (id: string, row: RegisterRowState) => void;
  onConvert: (id: string) => Promise<void>;
}

export function MarkStudentModal({ target, onClose, onSubmit, onConvert }: MarkStudentModalProps) {
  const [draft, setDraft] = useState<RegisterRowState | null>(null);
  const [isConverting, setConverting] = useState(false);

  // Editing works on a copy, so closing without submitting changes nothing.
  useEffect(() => {
    setDraft(target === null ? null : { ...target.row });
  }, [target]);

  if (target === null || draft === null) return null;

  const locked = scoresLocked(draft);

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={target.fullName}
      description={target.subtitle}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={draft.attendance === null}
            onClick={() => onSubmit(target.id, draft)}
          >
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {target.isVisitor ? (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-amber-600">
                <UserRoundPlus aria-hidden className="h-4 w-4" />
              </span>
            ) : (
              <Avatar fullName={target.fullName} size="sm" />
            )}
            <p className="truncate text-xs text-slate-500">
              {target.isVisitor ? 'Visitor' : 'Enrolled student'}
            </p>
          </div>
          <p className="shrink-0 text-xl font-bold text-primary">
            {draft.attendance === null ? '—' : rowScore(draft)}
            <span className="text-sm font-medium text-slate-400">/{MAX_SESSION_SCORE}</span>
          </p>
        </div>

        <div>
          <p className="label-micro mb-2">Attendance</p>
          <ChipGroup
            label={`Attendance for ${target.fullName}`}
            options={ATTENDANCE_OPTIONS}
            value={draft.attendance}
            onChange={(value) =>
              setDraft((current) => (current === null ? current : applyAttendance(current, value)))
            }
            className="w-full [&>button]:flex-1"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="label-micro mb-2">
              Participation
              <span className="ml-1 font-normal normal-case tracking-normal text-slate-300">
                /{MAX_PARTICIPATION}
              </span>
            </p>
            <Stepper
              label={`Participation for ${target.fullName}`}
              value={draft.participation}
              max={MAX_PARTICIPATION}
              disabled={locked}
              onChange={(value) =>
                setDraft((current) =>
                  current === null ? current : applyParticipation(current, value),
                )
              }
            />
          </div>

          <div>
            <p className="label-micro mb-2">
              Classwork
              <span className="ml-1 font-normal normal-case tracking-normal text-slate-300">
                /{MAX_CLASSWORK}
              </span>
            </p>
            <Stepper
              label={`Classwork for ${target.fullName}`}
              value={draft.classwork}
              max={MAX_CLASSWORK}
              disabled={locked}
              onChange={(value) =>
                setDraft((current) => (current === null ? current : applyClasswork(current, value)))
              }
            />
          </div>
        </div>

        {locked ? (
          <p className="text-xs text-slate-500">
            An absent student scores nothing for the session, so marks are disabled.
          </p>
        ) : null}

        {target.isConvertible ? (
          <div className="rounded-xl border border-primary/30 bg-primary-subtle p-3">
            <p className="text-xs text-primary">
              This visitor has attended three Sundays and can be enrolled into the class.
            </p>
            <Button
              size="sm"
              className="mt-2"
              isLoading={isConverting}
              onClick={() => {
                setConverting(true);
                void onConvert(target.id).finally(() => setConverting(false));
              }}
            >
              <UserRoundPlus aria-hidden className="h-4 w-4" />
              Enrol as a student
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
