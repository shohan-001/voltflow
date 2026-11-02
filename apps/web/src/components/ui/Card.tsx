import React from 'react';
import { cn } from '../../lib/utils';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  glow?: 'orange' | 'cyan' | 'crimson' | 'none';
}

export function Card({ className, glow = 'none', children, ...props }: CardProps) {
  const glowClasses = {
    orange: 'border-primary/40 shadow-[0_4px_24px_-4px_rgba(255,102,0,0.18)]',
    cyan: 'border-cyan-electric/40 shadow-[0_4px_24px_-4px_rgba(0,229,255,0.18)]',
    crimson: 'border-crimson-alert/60 shadow-[0_4px_24px_-4px_rgba(255,23,68,0.22)] ring-1 ring-crimson-alert/30',
    none: 'border-border shadow-sm hover:border-border/80',
  };

  return (
    <div
      className={cn(
        'rounded-xl bg-surface border p-5 transition-all duration-200',
        glowClasses[glow],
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
    <div className={cn('flex items-center justify-between pb-3', className)} {...props}>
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
        'text-xs font-semibold tracking-wide text-foreground/80 uppercase font-sans',
        className
      )}
      {...props}
    >
      {children}
    </h3>
  );
}
