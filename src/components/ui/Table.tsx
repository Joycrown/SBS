import { cn } from '@/lib/utils/cn';

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Caption for assistive technology; visually hidden. */
  caption: string;
}

export function Table({ caption, className, children, ...props }: TableProps) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)} {...props}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function TableHead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn('bg-slate-50', className)} {...props} />;
}

export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn('divide-y divide-slate-100', className)} {...props} />;
}

export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('transition-colors hover:bg-slate-50/60', className)} {...props} />;
}

export interface TableHeaderCellProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  /** Keeps the column visible while a wide grid scrolls horizontally. */
  isPinned?: boolean;
}

export function TableHeaderCell({ isPinned = false, className, ...props }: TableHeaderCellProps) {
  return (
    <th
      scope="col"
      className={cn(
        'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400',
        isPinned && 'sticky left-0 z-10 bg-slate-50',
        className,
      )}
      {...props}
    />
  );
}

export interface TableCellProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  isPinned?: boolean;
}

export function TableCell({ isPinned = false, className, ...props }: TableCellProps) {
  return (
    <td
      className={cn(
        'px-4 py-3 text-slate-700',
        isPinned && 'sticky left-0 z-10 bg-white',
        className,
      )}
      {...props}
    />
  );
}
