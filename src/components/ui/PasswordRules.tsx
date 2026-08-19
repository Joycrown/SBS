'use client';

import { Check, Circle } from 'lucide-react';
import { checkPassword, MIN_PASSWORD_LENGTH } from '@/lib/domain/credentials';
import { cn } from '@/lib/utils/cn';

export interface PasswordRulesProps {
  value: string;
  className?: string;
}

/** Rules are stated up front, not only after a failed submission. */
export function PasswordRules({ value, className }: PasswordRulesProps) {
  const check = checkPassword(value);

  const rules = [
    { met: check.hasMinLength, label: `At least ${MIN_PASSWORD_LENGTH} characters` },
    { met: check.hasLetter, label: 'Contains a letter' },
    { met: check.hasNumber, label: 'Contains a number' },
  ];

  return (
    <ul className={cn('space-y-1', className)}>
      {rules.map((rule) => (
        <li key={rule.label} className="flex items-center gap-2 text-xs">
          {rule.met ? (
            <Check aria-hidden className="h-3.5 w-3.5 shrink-0 text-success" />
          ) : (
            <Circle aria-hidden className="h-3.5 w-3.5 shrink-0 text-slate-300" />
          )}
          <span className={rule.met ? 'text-success' : 'text-slate-500'}>{rule.label}</span>
          <span className="sr-only">{rule.met ? 'met' : 'not met'}</span>
        </li>
      ))}
    </ul>
  );
}
