import React from 'react';
import { cn } from '../../lib/utils';
import { GridStatus, RelayState } from '@smartmeter/shared';

interface StatusBadgeProps {
  type?: 'grid' | 'relay' | 'online' | 'severity';
  status: string;
  className?: string;
  size?: 'sm' | 'md';
}

export function StatusBadge({
  type = 'grid',
  status,
  className,
  size = 'md',
}: StatusBadgeProps) {
  let label = status;
  let bgClasses = 'bg-surface-elevated text-muted-foreground border-border';
  let indicatorColor = 'bg-muted-foreground';

  if (type === 'grid') {
    switch (status as GridStatus) {
      case 'NORMAL':
        label = 'GRID NORMAL';
        bgClasses = 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30';
        indicatorColor = 'bg-emerald-neon';
        break;
      case 'VOLTAGE_SAG':
        label = 'VOLTAGE SAG (CEB)';
        bgClasses = 'bg-crimson-alert/15 text-crimson-alert border-crimson-alert/40 animate-pulse';
        indicatorColor = 'bg-crimson-alert';
        break;
      case 'VOLTAGE_SURGE':
        label = 'VOLTAGE SURGE (CEB)';
        bgClasses = 'bg-crimson-alert/15 text-crimson-alert border-crimson-alert/40 animate-pulse';
        indicatorColor = 'bg-crimson-alert';
        break;
      case 'OVERLOAD':
        label = 'OUTLET OVERLOAD (>4kW)';
        bgClasses = 'bg-primary/15 text-primary border-primary/40';
        indicatorColor = 'bg-primary';
        break;
      case 'OVERCURRENT':
        label = 'OVERCURRENT (>16A)';
        bgClasses = 'bg-primary/15 text-primary border-primary/40';
        indicatorColor = 'bg-primary';
        break;
      default:
        break;
    }
  } else if (type === 'relay') {
    if ((status as RelayState) === 'ON') {
      label = 'OUTLET POWER: ON';
      bgClasses = 'bg-primary/15 text-primary border-primary/40';
      indicatorColor = 'bg-primary';
    } else {
      label = 'OUTLET POWER: OFF';
      bgClasses = 'bg-surface-elevated text-muted-foreground border-border';
      indicatorColor = 'bg-muted-foreground';
    }
  } else if (type === 'online') {
    if (status === 'true' || status === 'ONLINE') {
      label = 'ONLINE';
      bgClasses = 'bg-emerald-neon/10 text-emerald-neon border-emerald-neon/30';
      indicatorColor = 'bg-emerald-neon';
    } else {
      label = 'OFFLINE';
      bgClasses = 'bg-surface-elevated text-muted-foreground border-border';
      indicatorColor = 'bg-muted-foreground';
    }
  } else if (type === 'severity') {
    if (status === 'CRITICAL') {
      bgClasses = 'bg-crimson-alert/15 text-crimson-alert border-crimson-alert/40';
      indicatorColor = 'bg-crimson-alert';
    } else if (status === 'WARNING') {
      bgClasses = 'bg-primary/15 text-primary border-primary/40';
      indicatorColor = 'bg-primary';
    } else {
      bgClasses = 'bg-cyan-electric/15 text-cyan-electric border-cyan-electric/40';
      indicatorColor = 'bg-cyan-electric';
    }
  }

  const sizeClasses =
    size === 'sm' ? 'text-[10px] px-2 py-0.5 gap-1.5' : 'text-xs px-2.5 py-1 gap-2';

  return (
    <span
      className={cn(
        'inline-flex items-center font-mono font-medium rounded-full border tracking-wide uppercase',
        sizeClasses,
        bgClasses,
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', indicatorColor)} />
      {label}
    </span>
  );
}
