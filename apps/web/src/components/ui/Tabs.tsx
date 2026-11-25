import React, { useId, useRef } from 'react';
import { cn } from '../../lib/utils';

export interface TabsProps<T extends string = string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: ReadonlyArray<{ value: T; label: React.ReactNode; content: React.ReactNode; disabled?: boolean }>;
  className?: string;
}

export function Tabs<T extends string>({ label, value, onChange, items, className }: TabsProps<T>) {
  const id = useId();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const moveFocus = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const enabled = items.map((item, i) => item.disabled ? -1 : i).filter((i) => i !== -1);
    if (!enabled.length) return;
    const current = enabled.indexOf(index);
    const position = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length;
    const next = enabled[position];
    buttons.current[next]?.focus();
    onChange(items[next].value);
  };

  return (
    <div className={cn('min-w-0', className)}>
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-border">
        {items.map((item, index) => (
          <button key={item.value} ref={(node) => { buttons.current[index] = node; }} type="button" role="tab"
            id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-selected={item.value === value}
            tabIndex={item.value === value ? 0 : -1} disabled={item.disabled}
            onClick={() => onChange(item.value)} onKeyDown={(event) => moveFocus(event, index)}
            className={cn('min-h-touch min-w-touch border-b-2 px-4 py-2 text-sm font-medium transition-colors enabled:hover:bg-surface-hover enabled:active:bg-surface-hover disabled:cursor-not-allowed disabled:text-muted-foreground',
              item.value === value ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground')}
          >{item.label}</button>
        ))}
      </div>
      {items.map((item, index) => (
        <div key={item.value} role="tabpanel" id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`}
          hidden={item.value !== value} tabIndex={0} className="pt-4">
          {item.content}
        </div>
      ))}
    </div>
  );
}
