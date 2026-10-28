import React from 'react';
import { cn } from '../../lib/utils';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  glow?: 'orange' | 'cyan' | 'crimson' | 'none';
}

export function Card({ className, glow = 'none', children, ...props }: CardProps) {
  const glowClasses = {
    orange: 'border-primary/40 shadow-glow',
    cyan: 'border-cyan-electric/40 shadow-glow-cyan',
    crimson: 'border-crimson-alert/40 shadow-glow-crimson',
    none: 'border-border',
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
        'text-xs font-semibold uppercase tracking-wider text-muted-foreground',
        className
      )}
      {...props}
    >
      {children}
    </h3>
  );
}
