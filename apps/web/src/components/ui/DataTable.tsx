import React from 'react';
import { cn } from '../../lib/utils';

export interface DataTableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  caption: string;
}

export const DataTable = React.forwardRef<HTMLTableElement, DataTableProps>(
  ({ caption, className, children, ...props }, ref) => (
    <div role="region" aria-label={caption} tabIndex={0} className="max-w-full overflow-x-auto rounded-panel border border-border bg-surface">
      <table ref={ref} className={cn('w-full border-collapse text-left font-sans text-sm text-foreground tabular-nums', className)} {...props}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  )
);
DataTable.displayName = 'DataTable';

export function TableHeader({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn('bg-background', className)} {...props} />;
}

export function TableBody(props: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody {...props} />;
}

export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('border-b border-border last:border-b-0', className)} {...props} />;
}

export function TableHead({ className, numeric, scope = 'col', ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return <th scope={scope} className={cn('whitespace-nowrap border-b border-border px-3 py-2.5 align-middle text-sm font-medium text-muted-foreground', numeric && 'text-right tabular-nums', className)} {...props} />;
}

export function TableCell({ className, numeric, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return <td className={cn('px-3 py-2.5 align-middle', numeric && 'whitespace-nowrap text-right tabular-nums', className)} {...props} />;
}
