'use client';

import { forwardRef } from 'react';
import { cn } from '@/lib/utils/cn';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  hint?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, hint, className, ...props },
  ref,
) {
  return (
    <label className={cn('flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5', className)}>
      <input
        ref={ref}
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 text-primary focus:ring-2 focus:ring-primary/30 focus:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50"
        {...props}
      />
      <span className="min-w-0">
        <span className="block text-sm text-slate-700">{label}</span>
        {hint === undefined ? null : (
          <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
        )}
      </span>
    </label>
  );
});
