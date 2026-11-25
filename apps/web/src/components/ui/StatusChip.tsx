import React from 'react';
import { cn } from '../../lib/utils';
import { statusStyles, type StatusTone } from './statusStyles';

export interface StatusChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
}

export function StatusChip({ tone = 'neutral', className, children, ...props }: StatusChipProps) {
  const styles = statusStyles[tone];
  return (
    <span className={cn('inline-flex min-h-[22px] items-center gap-2 whitespace-nowrap rounded-chip border bg-surface px-2 py-0.5 font-sans text-xs font-medium leading-4', styles.border, styles.text, className)} {...props}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', styles.dot)} />
      {children}
    </span>
  );
}
