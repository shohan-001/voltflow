import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from './Button';
import { statusStyles, type StatusTone } from './statusStyles';

export interface ToastProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title: React.ReactNode;
  tone?: StatusTone;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export function Toast({ title, tone = 'neutral', onDismiss, dismissLabel = 'Dismiss notification', className, children, role, ...props }: ToastProps) {
  return (
    <div className={cn('vf-overlay flex min-w-0 items-start gap-3 rounded-panel border border-border border-l-[3px] bg-surface p-4 text-sm leading-relaxed text-foreground', statusStyles[tone].edge, className)} {...props}>
      <div role={role ?? (tone === 'danger' ? 'alert' : 'status')} aria-atomic="true" className="min-w-0 flex-1">
        <p className={cn('font-medium', statusStyles[tone].text)}>{title}</p>
        {children && <div className="mt-1 break-words">{children}</div>}
      </div>
      {onDismiss && <Button type="button" variant="ghost" size="icon" onClick={onDismiss} aria-label={dismissLabel}><X aria-hidden="true" className="h-4 w-4" /></Button>}
    </div>
  );
}

export function ToastViewport({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-3', className)} {...props} />;
}
