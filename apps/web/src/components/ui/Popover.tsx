import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement>;
  id: string;
  label: string;
  align?: 'start' | 'end';
  width?: number;
  children: React.ReactNode;
  className?: string;
}

export function Popover({ open, onClose, triggerRef, id, label, align = 'end', width = 320, children, className }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [position, setPosition] = useState<React.CSSProperties>({});

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = triggerRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const panelWidth = Math.min(width, window.innerWidth - 32);
      const left = Math.max(16, Math.min(align === 'start' ? anchor.left : anchor.right - panelWidth, window.innerWidth - panelWidth - 16));
      const top = anchor.bottom + 8;
      setPosition({ left, top, width: panelWidth, maxHeight: Math.max(80, window.innerHeight - top - 16) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, triggerRef, align, width]);

  useEffect(() => {
    if (!open) return;
    const panel = ref.current;
    const first = panel?.querySelector<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]');
    (first ?? panel)?.focus();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel?.contains(target) && !triggerRef.current?.contains(target)) closeRef.current();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        triggerRef.current?.focus();
      }
    };
    const blur = (event: FocusEvent) => {
      if (!panel?.contains(event.target as Node) && !triggerRef.current?.contains(event.target as Node)) closeRef.current();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    document.addEventListener('focusin', blur);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('focusin', blur);
    };
  }, [open, triggerRef]);

  if (!open) return null;
  return createPortal(
    <div ref={ref} id={id} role="region" aria-label={label} tabIndex={-1} style={position}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input, select, [tabindex="0"]'))
          .filter((item) => !item.matches(':disabled') && item.tabIndex >= 0 && item.getClientRects().length > 0);
        if ((event.shiftKey && document.activeElement === items[0]) || (!event.shiftKey && document.activeElement === items[items.length - 1]) || !items.length) {
          closeRef.current();
          triggerRef.current?.focus();
          if (event.shiftKey) event.preventDefault();
        }
      }}
      className={cn('vf-overlay vf-menu fixed z-[60] overflow-y-auto rounded-panel border border-border bg-surface p-2 text-sm text-foreground', className)}>
      {children}
    </div>, document.body
  );
}
