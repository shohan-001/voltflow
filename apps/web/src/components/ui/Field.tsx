import React, { useId } from 'react';
import { cn } from '../../lib/utils';

export function HelperText({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs leading-relaxed text-muted-foreground', className)} {...props} />;
}

export function ErrorText({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p role="alert" className={cn('text-xs leading-relaxed text-danger-foreground', className)} {...props} />;
}

export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

export interface FieldProps {
  id?: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: (props: FieldControlProps) => React.ReactNode;
}

export function Field({ id, label, hint, error, className, children }: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionIds = [hint && `${controlId}-hint`, error && `${controlId}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('min-w-0 space-y-2', className)}>
      <label htmlFor={controlId} className="block text-sm font-medium leading-5 text-foreground">{label}</label>
      {children({ id: controlId, 'aria-describedby': descriptionIds, 'aria-invalid': error ? true : undefined })}
      {hint && <HelperText id={`${controlId}-hint`}>{hint}</HelperText>}
      {error && <ErrorText id={`${controlId}-error`}>{error}</ErrorText>}
    </div>
  );
}
