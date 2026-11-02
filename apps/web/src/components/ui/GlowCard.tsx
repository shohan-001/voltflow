import React, { useState } from 'react';
import type { MouseEvent, ReactNode, TouchEvent } from 'react';
import { cn } from '../../lib/utils';

export type GlowAccent = 'orange' | 'cyan' | 'emerald' | 'crimson' | 'amber' | 'indigo' | 'fuchsia';

const ACCENTS: Record<GlowAccent, string> = {
  orange: '255, 102, 0',
  cyan: '0, 229, 255',
  emerald: '0, 230, 118',
  crimson: '255, 23, 68',
  amber: '255, 179, 0',
  indigo: '129, 140, 248',
  fuchsia: '232, 121, 249',
};

const GRID_IMAGE =
  'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)';

interface GlowCardProps extends React.HTMLAttributes<HTMLDivElement> {
  accent?: GlowAccent;
  children: ReactNode;
  className?: string;
  glowOnHover?: boolean;
}

export function GlowCard({
  accent = 'orange',
  children,
  className,
  glowOnHover = true,
  ...props
}: GlowCardProps) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const rgb = ACCENTS[accent] || ACCENTS.orange;

  const moveTo = (clientX: number, clientY: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setPos({ x: clientX - rect.left, y: clientY - rect.top });
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    moveTo(e.clientX, e.clientY, e.currentTarget);
    props.onMouseMove?.(e);
  };

  const handleTouch = (e: TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (touch) {
      moveTo(touch.clientX, touch.clientY, e.currentTarget);
      setActive(true);
    }
    props.onTouchMove?.(e);
  };

  const gridMask = `radial-gradient(200px circle at ${pos.x}px ${pos.y}px, black, transparent 75%)`;

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseEnter={(e) => {
        setActive(true);
        props.onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setActive(false);
        props.onMouseLeave?.(e);
      }}
      onTouchStart={(e) => {
        handleTouch(e);
        props.onTouchStart?.(e);
      }}
      onTouchMove={handleTouch}
      onTouchEnd={(e) => {
        setActive(false);
        props.onTouchEnd?.(e);
      }}
      onFocus={(e) => {
        setActive(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false);
        props.onBlur?.(e);
      }}
      className={cn(
        'relative rounded-xl overflow-hidden transition-all duration-300 border border-border bg-surface shadow-sm',
        className
      )}
      {...props}
    >
      {/* Edge spotlight layer: bright border that follows cursor */}
      {glowOnHover && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 rounded-xl transition-opacity duration-300 z-0',
            active ? 'opacity-100' : 'opacity-0'
          )}
          style={{
            background: `radial-gradient(220px circle at ${pos.x}px ${pos.y}px, rgba(${rgb}, 0.85), transparent 70%)`,
            mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            maskComposite: 'exclude',
            WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMaskComposite: 'xor',
            padding: '1px',
          }}
        />
      )}

      {/* Card Face spotlight and interactive technical grid */}
      {glowOnHover && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 transition-opacity duration-300 z-0',
            active ? 'opacity-100' : 'opacity-0'
          )}
        >
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(320px circle at ${pos.x}px ${pos.y}px, rgba(${rgb}, 0.10), transparent 65%)`,
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: GRID_IMAGE,
              backgroundSize: '24px 24px',
              maskImage: gridMask,
              WebkitMaskImage: gridMask,
            }}
          />
        </div>
      )}

      {/* Card Content */}
      <div className="relative z-10 h-full flex flex-col">{children}</div>
    </div>
  );
}
