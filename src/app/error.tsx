'use client';

import { RotateCw } from 'lucide-react';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="h-1 bg-brand-red" />
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="card w-full max-w-sm p-8 text-center">
          <p className="text-sm font-semibold text-slate-900">Something went wrong</p>
          <p className="mt-1 text-sm text-slate-500">
            The page could not be shown. Trying again often clears it.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <RotateCw aria-hidden className="h-4 w-4" />
            Try again
          </button>
        </div>
      </div>
    </main>
  );
}
