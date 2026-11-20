export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

// Opaque neutral surfaces only. Text and dots/borders have separate contrast roles.
export const statusStyles: Record<StatusTone, { text: string; border: string; dot: string; edge: string }> = {
  neutral: { text: 'text-muted-foreground', border: 'border-border-control', dot: 'bg-muted-foreground', edge: 'border-l-border-control' },
  success: { text: 'text-success-foreground', border: 'border-success', dot: 'bg-success', edge: 'border-l-success' },
  warning: { text: 'text-warning-foreground', border: 'border-warning', dot: 'bg-warning', edge: 'border-l-warning' },
  danger: { text: 'text-danger-foreground', border: 'border-danger', dot: 'bg-danger', edge: 'border-l-danger' },
  accent: { text: 'text-accent-foreground', border: 'border-accent', dot: 'bg-accent', edge: 'border-l-accent' },
};
