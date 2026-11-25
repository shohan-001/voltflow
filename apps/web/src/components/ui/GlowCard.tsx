import React from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type GlowAccent = 'orange' | 'cyan' | 'emerald' | 'crimson' | 'amber' | 'indigo' | 'fuchsia';

interface GlowCardProps extends React.HTMLAttributes<HTMLDivElement> {
  accent?: GlowAccent;
  children: ReactNode;
  className?: string;
  glowOnHover?: boolean;
}

export function GlowCard({
  accent: _accent = 'orange',
  children,
  className,
  glowOnHover: _glowOnHover = true,
  ...props
}: GlowCardProps) {
  // Preserve the existing name/props and content wrapper for feature branches.
  // Decorative cursor/touch spotlights and grid masks are intentionally retired.
  return (
    <div className={cn('vf-panel relative min-w-0 rounded-panel border border-border bg-surface text-foreground', className)} {...props}>
      <div className="relative h-full flex flex-col">{children}</div>
    </div>
  );
}
