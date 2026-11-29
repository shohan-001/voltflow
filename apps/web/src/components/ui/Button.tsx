import React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', children, ...props }, ref) => {
    const base =
      'vf-button inline-flex min-h-touch min-w-touch items-center justify-center rounded-control border font-sans text-sm font-medium leading-5 select-none disabled:cursor-not-allowed disabled:border-border-control disabled:bg-surface-hover disabled:text-muted-foreground';

    const variants = {
      primary: 'vf-button-primary border-border-control bg-primary text-primary-foreground enabled:hover:bg-primary-hover',
      secondary: 'vf-raised border-border-control bg-surface text-foreground enabled:hover:bg-surface-hover',
      outline: 'vf-raised border-border-control bg-surface text-foreground enabled:hover:bg-surface-hover',
      danger: 'vf-raised border-danger bg-surface text-danger-foreground enabled:hover:bg-danger enabled:hover:text-danger-on-solid',
      ghost: 'border-transparent bg-transparent text-muted-foreground enabled:hover:bg-surface-hover enabled:hover:text-foreground',
    };

    const sizes = {
      sm: 'px-3 py-2 gap-1.5',
      md: 'px-4 py-2 gap-2',
      lg: 'min-h-12 px-6 py-3 text-base gap-2',
      icon: 'h-11 w-11 shrink-0 p-0',
    };

    return (
      <button
        ref={ref}
        className={cn(base, variants[variant], sizes[size], className)}
        {...props}
      >
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
