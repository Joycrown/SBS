'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export type ToastTone = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
}

interface ToastContextValue {
  notify: (tone: ToastTone, message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/**
 * Errors stay longer than confirmations: a success only reassures, while an error has to be read and
 * understood before it is worth dismissing.
 */
const DISMISS_AFTER_MS: Record<ToastTone, number> = {
  success: 4000,
  info: 4000,
  error: 9000,
};

/** More than this on screen and the newest is pushed out of view, so the oldest goes instead. */
const MAX_VISIBLE = 3;

const TONE_STYLE: Record<ToastTone, { icon: React.ReactNode; className: string }> = {
  success: {
    icon: <CheckCircle2 aria-hidden className="h-4 w-4 text-success" />,
    className: 'border-success/30',
  },
  error: {
    icon: <AlertCircle aria-hidden className="h-4 w-4 text-danger" />,
    className: 'border-danger/30',
  },
  info: {
    icon: <Info aria-hidden className="h-4 w-4 text-primary" />,
    className: 'border-primary/30',
  },
};

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (context === null) throw new Error('useToast must be used inside ToastProvider');
  return context;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (tone: ToastTone, message: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);

      setToasts((current) => {
        // A register saving several rows can fail the same way for each. Repeating one message
        // three times says nothing more than saying it once.
        const duplicate = current.find(
          (toast) => toast.message === message && toast.tone === tone,
        );
        if (duplicate !== undefined) return current;

        return [...current, { id, tone, message }].slice(-MAX_VISIBLE);
      });

      setTimeout(() => dismiss(id), DISMISS_AFTER_MS[tone]);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Not a live region itself: each toast declares its own urgency, so an error interrupts a
          screen reader while a confirmation waits for a pause. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border bg-white px-4 py-3 shadow-raised animate-fade-in',
              TONE_STYLE[toast.tone].className,
            )}
          >
            <span className="mt-0.5 shrink-0">{TONE_STYLE[toast.tone].icon}</span>
            <p className="flex-1 text-sm text-slate-700">{toast.message}</p>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
              className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <X aria-hidden className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
