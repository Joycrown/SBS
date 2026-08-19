'use client';

import { forwardRef } from 'react';
import { cn } from '@/lib/utils/cn';
import { useFieldContext } from './Field';

const CONTROL_BASE =
  'w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400';

function borderClass(hasError: boolean): string {
  return hasError ? 'border-danger focus:border-danger' : 'border-slate-200 focus:border-primary';
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, hasError, ...props },
  ref,
) {
  const field = useFieldContext();
  const invalid = hasError ?? field?.hasError ?? false;

  return (
    <input
      ref={ref}
      id={props.id ?? field?.controlId}
      aria-describedby={props['aria-describedby'] ?? field?.describedBy}
      aria-invalid={invalid || undefined}
      className={cn(CONTROL_BASE, 'h-11', borderClass(invalid), className)}
      {...props}
    />
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, hasError, rows = 3, ...props },
  ref,
) {
  const field = useFieldContext();
  const invalid = hasError ?? field?.hasError ?? false;

  return (
    <textarea
      ref={ref}
      rows={rows}
      id={props.id ?? field?.controlId}
      aria-describedby={props['aria-describedby'] ?? field?.describedBy}
      aria-invalid={invalid || undefined}
      className={cn(CONTROL_BASE, 'py-2.5', borderClass(invalid), className)}
      {...props}
    />
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, hasError, children, ...props },
  ref,
) {
  const field = useFieldContext();
  const invalid = hasError ?? field?.hasError ?? false;

  return (
    <select
      ref={ref}
      id={props.id ?? field?.controlId}
      aria-describedby={props['aria-describedby'] ?? field?.describedBy}
      aria-invalid={invalid || undefined}
      className={cn(CONTROL_BASE, 'h-11 pr-8', borderClass(invalid), className)}
      {...props}
    >
      {children}
    </select>
  );
});
