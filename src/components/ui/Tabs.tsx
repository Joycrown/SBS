'use client';

import { useRef } from 'react';
import { moveIndex } from '@/lib/domain/stepper';
import { cn } from '@/lib/utils/cn';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface TabsProps<T extends string> {
  label: string;
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function Tabs<T extends string>({ label, items, value, onChange, className }: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (direction === 0) return;

    event.preventDefault();
    const target = moveIndex(activeIndex, direction, items.length);
    const item = items[target];
    if (item === undefined) return;

    onChange(item.value);
    refs.current[target]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex gap-1 overflow-x-auto border-b border-slate-100 scrollbar-none',
        className,
      )}
    >
      {items.map((item, index) => {
        const isActive = item.value === value;

        return (
          <button
            key={item.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={index === activeIndex ? 0 : -1}
            onClick={() => onChange(item.value)}
            className={cn(
              '-mb-px min-h-11 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              isActive
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-500 hover:text-slate-900',
            )}
          >
            {item.label}
            {item.count === undefined ? null : (
              <span className="ml-1.5 text-xs text-slate-400">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
