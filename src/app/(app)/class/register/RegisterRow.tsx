'use client';

import { AlertCircle, Check, Loader2, RotateCw } from 'lucide-react';
import { Avatar, ChipGroup, type ChipOption } from '@/components/ui';
import { Stepper } from '@/components/ui/Stepper';
import type { AttendanceStatus, Student } from '@/lib/data/types';
import { rowScore, scoresLocked, type RegisterRowState } from '@/lib/domain/register';
import { MAX_CLASSWORK, MAX_PARTICIPATION, MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { cn } from '@/lib/utils/cn';

const ATTENDANCE_OPTIONS: ReadonlyArray<ChipOption<AttendanceStatus>> = [
  { value: 'present', label: 'Present', tone: 'success' },
  { value: 'late', label: 'Late', tone: 'warning' },
  { value: 'absent', label: 'Absent', tone: 'danger' },
];

export interface RegisterRowProps {
  student: Student;
  row: RegisterRowState;
  isReadOnly: boolean;
  onAttendance: (value: AttendanceStatus) => void;
  onParticipation: (value: number | null) => void;
  onClasswork: (value: number | null) => void;
  onRetry: () => void;
}

export function RegisterRow({
  student,
  row,
  isReadOnly,
  onAttendance,
  onParticipation,
  onClasswork,
  onRetry,
}: RegisterRowProps) {
  const locked = scoresLocked(row);
  const score = rowScore(row);
  const isUnrecorded = row.attendance === null;

  return (
    <li
      className={cn(
        'border-b border-slate-100 px-4 py-3.5 last:border-b-0',
        row.save === 'failed' && 'bg-danger-subtle',
        isUnrecorded && 'bg-slate-50/60',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar fullName={student.fullName} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{student.fullName}</p>
            <p className="truncate text-xs text-slate-400">{student.studentCode}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <SaveIndicator state={row.save} onRetry={onRetry} />
          <p
            className={cn(
              'tabular-nums text-right text-sm font-bold',
              isUnrecorded ? 'text-slate-300' : 'text-primary',
            )}
          >
            {isUnrecorded ? '—' : score}
            <span className="text-xs font-medium text-slate-400">/{MAX_SESSION_SCORE}</span>
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        <ChipGroup
          label={`Attendance for ${student.fullName}`}
          options={ATTENDANCE_OPTIONS}
          value={row.attendance}
          onChange={onAttendance}
          disabled={isReadOnly}
          className="w-full max-w-md [&>button]:flex-1"
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
          <ScoreField
            label="Participation"
            studentName={student.fullName}
            value={row.participation}
            max={MAX_PARTICIPATION}
            disabled={isReadOnly || locked}
            onChange={onParticipation}
          />
          <ScoreField
            label="Classwork"
            studentName={student.fullName}
            value={row.classwork}
            max={MAX_CLASSWORK}
            disabled={isReadOnly || locked}
            onChange={onClasswork}
          />
        </div>
      </div>
    </li>
  );
}

function ScoreField({
  label,
  studentName,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string;
  studentName: string;
  value: number | null;
  max: number;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-none sm:justify-start">
      <span className="label-micro min-w-0 truncate">
        {label}
        <span className="ml-1 font-normal normal-case tracking-normal text-slate-300">/{max}</span>
      </span>
      <Stepper
        label={`${label} for ${studentName}`}
        value={value}
        max={max}
        disabled={disabled}
        onChange={onChange}
        className="shrink-0"
      />
    </div>
  );
}

function SaveIndicator({
  state,
  onRetry,
}: {
  state: RegisterRowState['save'];
  onRetry: () => void;
}) {
  if (state === 'saving') {
    return (
      <span role="status" aria-label="Saving">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin text-slate-400" />
      </span>
    );
  }

  if (state === 'saved') {
    return (
      <span role="status" aria-label="Saved">
        <Check aria-hidden className="h-4 w-4 text-success" />
      </span>
    );
  }

  if (state === 'failed') {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="flex min-h-9 items-center gap-1.5 rounded-lg border border-danger/40 px-2 text-xs font-semibold text-danger transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <AlertCircle aria-hidden className="h-3.5 w-3.5" />
        Retry
        <RotateCw aria-hidden className="h-3.5 w-3.5" />
      </button>
    );
  }

  return null;
}
