'use client';

import { useEffect, useRef } from 'react';
import { Card } from '@/components/ui';
import type { ClassSession, Quarter, Uuid } from '@/lib/data/types';
import { parseDateOnly } from '@/lib/domain/calendar';
import type { ChurchTime } from '@/lib/domain/clock';
import { sessionAccess } from '@/lib/domain/sessionAccess';
import { cn } from '@/lib/utils/cn';

export interface WeekSelectorProps {
  sessions: readonly ClassSession[];
  quarter: Quarter;
  activeId: Uuid;
  now: ChurchTime;
  onSelect: (id: Uuid) => void;
  /** Called instead of onSelect when a workforce member taps a Sunday that has not happened. */
  onBlocked: (session: ClassSession) => void;
  canOpenAnySession: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function WeekSelector({
  sessions,
  quarter,
  activeId,
  now,
  onSelect,
  onBlocked,
  canOpenAnySession,
}: WeekSelectorProps) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [activeId]);

  return (
    <Card className="p-3">
      <div className="flex items-baseline justify-between px-1 pb-2">
        <p className="label-micro">{quarter.label}</p>
        <p className="text-xs text-slate-400">
          {sessions.length} weeks · greyed Sundays are read-only
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="Select Sunday"
        className="flex gap-1.5 overflow-x-auto pb-1"
      >
        {sessions.map((session) => {
          const isActive = session.id === activeId;
          const date = parseDateOnly(session.sessionDate);
          const access = sessionAccess(session.sessionDate, now);
          const isPast = access === 'closed';
          const isFuture = access === 'future' && !canOpenAnySession;

          return (
            <button
              key={session.id}
              ref={isActive ? activeRef : undefined}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-label={`Week ${session.weekOrdinal}, ${session.sessionDate}${
                isPast ? ', closed' : isFuture ? ', not yet' : ''
              }`}
              onClick={() => (isFuture ? onBlocked(session) : onSelect(session.id))}
              className={cn(
                'flex min-h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                isActive
                  ? 'border-primary bg-primary text-white'
                  : isFuture
                    ? 'border-dashed border-slate-200 bg-white text-slate-300'
                    : isPast
                      ? 'border-slate-100 bg-slate-50 text-slate-400 hover:border-slate-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-primary/40 hover:text-primary',
              )}
            >
              <span
                className={cn(
                  'text-[10px] font-semibold uppercase',
                  isActive ? 'text-white/70' : 'text-slate-400',
                )}
              >
                {MONTHS[date.getUTCMonth()]}
              </span>
              <span className="text-base font-bold leading-tight">{date.getUTCDate()}</span>
              <span className={cn('text-[10px]', isActive ? 'text-white/70' : 'text-slate-400')}>
                W{session.weekOrdinal}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
