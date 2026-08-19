'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export interface PaginationProps {
  total: number;
  pageSize: number;
  offset: number;
  onOffsetChange: (offset: number) => void;
  className?: string;
}

export function Pagination({
  total,
  pageSize,
  offset,
  onOffsetChange,
  className,
}: PaginationProps) {
  if (total <= pageSize) return null;

  const page = Math.floor(offset / pageSize) + 1;
  const pageCount = Math.ceil(total / pageSize);
  const from = offset + 1;
  const to = Math.min(offset + pageSize, total);

  return (
    <div className={cn('flex items-center justify-between gap-3 px-1 py-3', className)}>
      <p className="text-xs text-slate-500">
        {from}–{to} of {total}
      </p>

      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600"
        >
          <ChevronLeft aria-hidden className="h-4 w-4" />
        </button>

        <span aria-current="page" className="px-2 text-xs font-semibold text-slate-700">
          {page} / {pageCount}
        </span>

        <button
          type="button"
          aria-label="Next page"
          disabled={page >= pageCount}
          onClick={() => onOffsetChange(offset + pageSize)}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600"
        >
          <ChevronRight aria-hidden className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
