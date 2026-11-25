import React from 'react';
import { cn } from '../../lib/utils';

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn('min-h-4 animate-pulse rounded-control bg-surface-hover', className)}
      {...props}
    />
  );
}
