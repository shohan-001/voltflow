import React from 'react';
import { cn } from '../../lib/utils';

const controlClasses = 'vf-inset w-full rounded-control border border-border-control bg-surface px-3 py-2 font-sans text-base leading-6 text-foreground placeholder:text-muted-foreground transition-colors focus:border-focus aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-muted-foreground sm:text-sm';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(controlClasses, 'min-h-touch', className)} {...props} />
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(controlClasses, 'min-h-24 resize-y', className)} {...props} />
);
Textarea.displayName = 'Textarea';
