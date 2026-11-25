import React from 'react';
import { GridStatus, RelayState } from '@smartmeter/shared';
import { cn } from '../../lib/utils';
import { StatusChip } from './StatusChip';
import type { StatusTone } from './statusStyles';

interface StatusBadgeProps {
  type?: 'grid' | 'relay' | 'online' | 'severity';
  status: string;
  className?: string;
  size?: 'sm' | 'md';
}

export function StatusBadge({ type = 'grid', status, className, size = 'md' }: StatusBadgeProps) {
  let label = status;
  let tone: StatusTone = 'neutral';

  if (type === 'grid') {
    switch (status as GridStatus) {
      case 'NORMAL': label = 'Grid normal'; tone = 'success'; break;
      case 'VOLTAGE_SAG': label = 'Voltage sag'; tone = 'danger'; break;
      case 'VOLTAGE_SURGE': label = 'Voltage surge'; tone = 'danger'; break;
      case 'OVERLOAD': label = 'Overload'; tone = 'warning'; break;
      case 'OVERCURRENT': label = 'Overcurrent'; tone = 'warning'; break;
      default: break;
    }
  } else if (type === 'relay') {
    if ((status as RelayState) === 'ON') { label = 'On'; tone = 'neutral'; }
    else { label = 'Off'; }
  } else if (type === 'online') {
    if (status === 'true' || status === 'ONLINE') { label = 'Online'; tone = 'success'; }
    else { label = 'Offline'; }
  } else if (type === 'severity') {
    if (status === 'CRITICAL') { label = 'Critical'; tone = 'danger'; }
    else if (status === 'WARNING') { label = 'Warning'; tone = 'warning'; }
    else if (status === 'INFO') { label = 'Info'; }
  }

  return <StatusChip tone={tone} className={cn(size === 'md' && 'px-2.5 py-1', className)}>{label}</StatusChip>;
}
