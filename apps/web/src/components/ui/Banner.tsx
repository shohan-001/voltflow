import React from 'react';
import { cn } from '../../lib/utils';
import { statusStyles, type StatusTone } from './statusStyles';

export interface BannerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: React.ReactNode;
  tone?: StatusTone;
}

export function Banner({ title, tone = 'neutral', className, children, ...props }: BannerProps) {
  return (
    <div className={cn('min-w-0 rounded-panel border border-border border-l-[3px] bg-surface px-4 py-3 text-sm leading-relaxed text-foreground', statusStyles[tone].edge, className)} {...props}>
      {title && <p className={cn('font-medium', statusStyles[tone].text)}>{title}</p>}
      {children && <div className={cn(title && 'mt-1')}>{children}</div>}
    </div>
  );
}
