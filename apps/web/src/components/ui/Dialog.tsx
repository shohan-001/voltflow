import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from './Button';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  initialFocusRef?: React.RefObject<HTMLElement>;
  dismissible?: boolean;
  closeOnBackdropClick?: boolean;
  className?: string;
}

export function Dialog({ open, onClose, title, description, children, footer, initialFocusRef, dismissible = true, closeOnBackdropClick = false, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Native modal dialogs provide an inert background and focus restoration.
      // The owner alone controls open/closed state.
      dialog.showModal();
      initialFocusRef?.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialFocusRef]);

  const keepFocusInDialog = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget;
    const candidates = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex], [contenteditable="true"]'
    )).filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert]') && element.getClientRects().length > 0);
    const first = candidates[0];
    const last = candidates[candidates.length - 1];
    if (!first) {
      event.preventDefault();
      dialog.focus();
    } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
      event.preventDefault();
      first.focus();
    }
  };

  // A portal keeps parent grid/stack spacing from moving the modal surface.
  return createPortal(
    <dialog ref={ref} tabIndex={-1} aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
      onKeyDown={keepFocusInDialog}
      onClick={(event) => {
        if (!closeOnBackdropClick || !dismissible || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
      onCancel={(event) => { event.preventDefault(); if (dismissible) onClose(); }}
      onClose={() => { if (open) onClose(); }}
      className={cn('vf-dialog vf-overlay m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-dialog border border-border bg-surface p-0 text-foreground max-sm:mb-0 max-sm:mt-auto max-sm:max-h-[calc(100dvh-1rem)] max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none', className)}>
      <div className="flex items-start gap-4 border-b border-border p-4 sm:p-6">
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-title`} className="text-lg font-medium leading-7">{title}</h2>
          {description && <div id={`${id}-description`} className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</div>}
        </div>
        {dismissible && <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog"><X aria-hidden="true" className="h-4 w-4" /></Button>}
      </div>
      {children && <div className="p-4 sm:p-6">{children}</div>}
      {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border p-4 max-sm:flex-col-reverse max-sm:[&>*]:w-full sm:px-6">{footer}</div>}
    </dialog>,
    document.body
  );
}
