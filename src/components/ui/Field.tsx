'use client';

import { createContext, useContext, useId } from 'react';
import { cn } from '@/lib/utils/cn';

interface FieldContextValue {
  controlId: string;
  describedBy: string | undefined;
  hasError: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}

export interface FieldProps {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function Field({ label, hint, error, required = false, className, children }: FieldProps) {
  const controlId = useId();
  const messageId = `${controlId}-message`;
  const message = error ?? hint;

  return (
    <FieldContext.Provider
      value={{
        controlId,
        describedBy: message === undefined ? undefined : messageId,
        hasError: error !== undefined,
      }}
    >
      <div className={cn('flex flex-col gap-1.5', className)}>
        <label htmlFor={controlId} className="text-sm font-medium text-slate-700">
          {label}
          {required ? <span className="ml-0.5 text-danger">*</span> : null}
        </label>
        {children}
        {message === undefined ? null : (
          <p
            id={messageId}
            className={cn('text-xs', error === undefined ? 'text-slate-500' : 'text-danger')}
          >
            {message}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}
