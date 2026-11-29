import React from 'react';
import { cn } from '../../lib/utils';

export interface SegmentedControlProps<T extends string = string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: React.ReactNode; disabled?: boolean }>;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({ label, value, onChange, options, disabled, className }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('vf-inset inline-flex max-w-full flex-wrap gap-1 rounded-control border border-border-control bg-surface p-1', className)}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} disabled={disabled || option.disabled} onClick={() => onChange(option.value)}
          className={cn('min-h-touch min-w-touch rounded-control border px-3 py-2 text-sm font-medium leading-5 transition-colors disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted-foreground',
            option.value === value ? 'vf-raised border-border-control bg-surface-hover text-foreground' : 'border-transparent text-muted-foreground enabled:hover:bg-surface-hover enabled:hover:text-foreground')}
        >{option.label}</button>
      ))}
    </div>
  );
}
