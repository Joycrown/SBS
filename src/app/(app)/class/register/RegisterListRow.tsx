'use client';

import { Check, ChevronRight, Loader2, RotateCw, UserRoundPlus, X } from 'lucide-react';
import { Avatar, Badge } from '@/components/ui';
import type { AttendanceStatus } from '@/lib/data/types';
import { rowScore, type RegisterRowState } from '@/lib/domain/register';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { cn } from '@/lib/utils/cn';

export interface RegisterListRowProps {
  fullName: string;
  subtitle: string;
  row: RegisterRowState;
  isVisitor?: boolean;
  isConvertible?: boolean;
  isReadOnly: boolean;
  onOpen: () => void;
  onRetry: () => void;
}

const MARK_STYLE: Record<AttendanceStatus, { className: string; label: string }> = {
  present: { className: 'border-success bg-success text-white', label: 'Present' },
  late: { className: 'border-warning bg-warning text-white', label: 'Late' },
  absent: { className: 'border-danger bg-danger text-white', label: 'Absent' },
};

export function RegisterListRow({
  fullName,
  subtitle,
  row,
  isVisitor = false,
  isConvertible = false,
  isReadOnly,
  onOpen,
  onRetry,
}: RegisterListRowProps) {
  const status = row.attendance;
  const mark = status === null ? null : MARK_STYLE[status];

  return (
    <li
      className={cn(
        'border-b border-slate-100 last:border-b-0',
        row.save === 'failed' && 'bg-danger-subtle',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        disabled={isReadOnly}
        aria-label={`${fullName}${mark === null ? ', not marked' : `, ${mark.label}`}`}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-not-allowed"
      >
        <span
          aria-hidden
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
            mark === null ? 'border-slate-200 bg-white' : mark.className,
          )}
        >
          {status === 'absent' ? (
            <X className="h-4 w-4" strokeWidth={3} />
          ) : status === null ? null : (
            <Check className="h-4 w-4" strokeWidth={3} />
          )}
        </span>

        {isVisitor ? (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-amber-600">
            <UserRoundPlus aria-hidden className="h-4 w-4" />
          </span>
        ) : (
          <Avatar fullName={fullName} size="sm" />
        )}

        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-slate-900">{fullName}</span>
            {isConvertible ? <Badge tone="primary">Ready</Badge> : null}
          </span>
          <span className="block truncate text-xs text-slate-400">{subtitle}</span>
        </span>

        <span className="flex shrink-0 items-center gap-2">
          {row.save === 'saving' ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin text-slate-400" />
          ) : null}
          <span
            className={cn(
              'text-sm font-bold tabular-nums',
              status === null ? 'text-slate-300' : 'text-primary',
            )}
          >
            {status === null ? '—' : rowScore(row)}
            <span className="text-xs font-medium text-slate-400">/{MAX_SESSION_SCORE}</span>
          </span>
          <ChevronRight aria-hidden className="h-4 w-4 text-slate-300" />
        </span>
      </button>

      {row.save === 'failed' ? (
        <div className="flex items-center justify-between gap-2 px-4 pb-3">
          <p className="text-xs text-danger">This entry did not save.</p>
          <button
            type="button"
            onClick={onRetry}
            className="flex min-h-9 items-center gap-1.5 rounded-lg border border-danger/40 px-2.5 text-xs font-semibold text-danger transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Retry
            <RotateCw aria-hidden className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </li>
  );
}
