'use client';

import { Minus, Plus } from 'lucide-react';
import { nextStep, parseStepInput } from '@/lib/domain/stepper';
import { cn } from '@/lib/utils/cn';

export interface StepperProps {
  label: string;
  value: number | null;
  max: number;
  min?: number;
  disabled?: boolean;
  onChange: (value: number | null) => void;
  className?: string;
}

export function Stepper({
  label,
  value,
  max,
  min = 0,
  disabled = false,
  onChange,
  className,
}: StepperProps) {
  const bounds = { min, max };
  const atMin = value !== null && value <= min;
  const atMax = value !== null && value >= max;

  return (
    <div
      className={cn(
        'inline-flex min-h-[46px] items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white',
        disabled && 'opacity-40',
        className,
      )}
    >
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={disabled || atMin}
        onClick={() => onChange(nextStep(value, -1, bounds))}
        className="flex w-9 items-center justify-center text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
      >
        <Minus aria-hidden className="h-4 w-4" />
      </button>

      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value ?? undefined}
        role="spinbutton"
        disabled={disabled}
        value={value ?? ''}
        placeholder="–"
        onChange={(event) => onChange(parseStepInput(event.target.value, bounds))}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            onChange(nextStep(value, 1, bounds));
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            onChange(nextStep(value, -1, bounds));
          }
        }}
        className="w-12 border-x border-slate-200 text-center text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary/30 disabled:bg-slate-50"
      />

      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={disabled || atMax}
        onClick={() => onChange(nextStep(value, 1, bounds))}
        className="flex w-9 items-center justify-center text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
      >
        <Plus aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}
