import React from 'react';
import { cn } from '../../lib/utils';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  glow?: 'orange' | 'cyan' | 'crimson' | 'none';
}

export function Card({ className, glow: _glow = 'none', children, ...props }: CardProps) {
  // Retain the legacy glow prop; depth comes from neutral edge lighting.
  return (
    <div
      className={cn(
        'vf-panel min-w-0 rounded-panel border border-border bg-surface p-4 text-foreground sm:p-6',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3 pb-4', className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        'font-display text-base font-semibold leading-6 text-foreground',
        className
      )}
      {...props}
    >
      {children}
    </h3>
  );
}
