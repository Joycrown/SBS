'use client';

import { AlertTriangle } from 'lucide-react';
import type { ContactMatch } from '@/lib/data/repository';

export interface DuplicateWarningProps {
  matches: readonly ContactMatch[];
  /** What is being added, for the sentence: "student", "visitor". */
  noun: string;
}

/**
 * Names whoever already holds a phone or email being entered.
 *
 * A warning, never a refusal: siblings share a guardian's number and a couple may share an address,
 * so this exists to catch the same person entered twice, not to police contact details. Saving
 * again confirms.
 */
export function DuplicateWarning({ matches, noun }: DuplicateWarningProps) {
  if (matches.length === 0) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning-subtle px-3.5 py-3"
    >
      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-amber-800">
          {matches.length === 1
            ? 'Someone already has these details'
            : `${matches.length} people already have these details`}
        </p>
        <ul className="mt-1 space-y-0.5">
          {matches.map((match) => (
            <li key={`${match.kind}-${match.id}`} className="text-xs text-slate-600">
              <span className="font-medium text-slate-800">{match.fullName}</span>{' '}
              {match.kind === 'visitor' ? 'is a visitor' : 'is a student'}
              {match.className === null ? '' : ` in ${match.className}`} with the same {match.field}
              .
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-xs text-slate-600">
          Families often share a number, so this may be right. If it is a different person, save
          again to add this {noun}.
        </p>
      </div>
    </div>
  );
}
