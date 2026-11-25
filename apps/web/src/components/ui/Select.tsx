import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className="relative min-w-0">
      <select ref={ref} className={cn('vf-inset min-h-touch w-full appearance-none rounded-control border border-border-control bg-surface py-2 pl-3 pr-10 font-sans text-base leading-6 text-foreground transition-colors focus:border-focus aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted-foreground sm:text-sm', className)} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  )
);
Select.displayName = 'Select';
