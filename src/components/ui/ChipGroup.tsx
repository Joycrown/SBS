'use client';

import { useRef } from 'react';
import { moveIndex } from '@/lib/domain/stepper';
import { cn } from '@/lib/utils/cn';

export type ChipTone = 'primary' | 'success' | 'warning' | 'danger';

const SELECTED_TONE: Record<ChipTone, string> = {
  primary: 'bg-primary text-white border-primary',
  success: 'bg-success text-white border-success',
  warning: 'bg-warning text-white border-warning',
  danger: 'bg-danger text-white border-danger',
};

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  tone?: ChipTone;
  hint?: string;
}

export interface ChipGroupProps<T extends string> {
  label: string;
  options: ReadonlyArray<ChipOption<T>>;
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Segmented selector following EGC's chip pattern. The group is a single tab stop and moves
 * selection with the arrow keys, so a teacher can run down a register from the keyboard.
 */
export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  size = 'md',
  className,
}: ChipGroupProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const focusIndex = selectedIndex === -1 ? 0 : selectedIndex;

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;

    if (direction === 0 || disabled) return;

    event.preventDefault();
    const target = moveIndex(focusIndex, direction, options.length);
    const option = options[target];
    if (option === undefined) return;

    onChange(option.value);
    refs.current[target]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn('inline-flex flex-wrap gap-1.5', className)}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value;

        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={option.hint ?? option.label}
            disabled={disabled}
            tabIndex={index === focusIndex ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-lg border font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1',
              'disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'min-h-9 px-2.5 text-xs' : 'min-h-11 px-3.5 text-sm',
              isSelected
                ? SELECTED_TONE[option.tone ?? 'primary']
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
