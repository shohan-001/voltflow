import React from 'react';
import { cn } from '../../lib/utils';

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn('min-h-4 rounded bg-border motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}
