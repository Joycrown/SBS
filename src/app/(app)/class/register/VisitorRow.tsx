'use client';

import { UserRoundPlus } from 'lucide-react';
import { Badge, Button, ChipGroup, type ChipOption } from '@/components/ui';
import { Stepper } from '@/components/ui/Stepper';
import type { AttendanceStatus } from '@/lib/data/types';
import { rowScore, scoresLocked, type RegisterRowState } from '@/lib/domain/register';
import { MAX_CLASSWORK, MAX_PARTICIPATION, MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { cn } from '@/lib/utils/cn';

const ATTENDANCE_OPTIONS: ReadonlyArray<ChipOption<AttendanceStatus>> = [
  { value: 'present', label: 'Present', tone: 'success' },
  { value: 'late', label: 'Late', tone: 'warning' },
  { value: 'absent', label: 'Absent', tone: 'danger' },
];

export interface VisitorRowProps {
  fullName: string;
  attendedCount: number;
  isConvertible: boolean;
  isConverting: boolean;
  row: RegisterRowState;
  isReadOnly: boolean;
  onAttendance: (value: AttendanceStatus) => void;
  onParticipation: (value: number | null) => void;
  onClasswork: (value: number | null) => void;
  onConvert: () => void;
}

export function VisitorRow({
  fullName,
  attendedCount,
  isConvertible,
  isConverting,
  row,
  isReadOnly,
  onAttendance,
  onParticipation,
  onClasswork,
  onConvert,
}: VisitorRowProps) {
  const locked = scoresLocked(row);
  const isUnrecorded = row.attendance === null;

  return (
    <li
      className={cn(
        'border-b border-slate-100 px-4 py-3.5 last:border-b-0',
        isUnrecorded && 'bg-slate-50/60',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-amber-600">
            <UserRoundPlus aria-hidden className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{fullName}</p>
            <p className="truncate text-xs text-slate-400">
              Visitor · {attendedCount} {attendedCount === 1 ? 'Sunday' : 'Sundays'} attended
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isConvertible ? <Badge tone="primary">Ready</Badge> : null}
          <p
            className={cn(
              'text-right text-sm font-bold tabular-nums',
              isUnrecorded ? 'text-slate-300' : 'text-primary',
            )}
          >
            {isUnrecorded ? '—' : rowScore(row)}
            <span className="text-xs font-medium text-slate-400">/{MAX_SESSION_SCORE}</span>
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        <ChipGroup
          label={`Attendance for ${fullName}`}
          options={ATTENDANCE_OPTIONS}
          value={row.attendance}
          onChange={onAttendance}
          disabled={isReadOnly}
          className="w-full max-w-md [&>button]:flex-1"
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-none sm:justify-start">
            <span className="label-micro min-w-0 truncate">
              Participation
              <span className="ml-1 font-normal normal-case tracking-normal text-slate-300">
                /{MAX_PARTICIPATION}
              </span>
            </span>
            <Stepper
              label={`Participation for ${fullName}`}
              value={row.participation}
              max={MAX_PARTICIPATION}
              disabled={isReadOnly || locked}
              onChange={onParticipation}
              className="shrink-0"
            />
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-none sm:justify-start">
            <span className="label-micro min-w-0 truncate">
              Classwork
              <span className="ml-1 font-normal normal-case tracking-normal text-slate-300">
                /{MAX_CLASSWORK}
              </span>
            </span>
            <Stepper
              label={`Classwork for ${fullName}`}
              value={row.classwork}
              max={MAX_CLASSWORK}
              disabled={isReadOnly || locked}
              onChange={onClasswork}
              className="shrink-0"
            />
          </div>
        </div>

        {isConvertible && !isReadOnly ? (
          <Button size="sm" isLoading={isConverting} onClick={onConvert}>
            <UserRoundPlus aria-hidden className="h-4 w-4" />
            Enrol as a student
          </Button>
        ) : null}
      </div>
    </li>
  );
}
