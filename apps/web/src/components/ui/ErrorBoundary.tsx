import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] text-center p-6 space-y-4 max-w-lg mx-auto">
          <div className="h-16 w-16 rounded-2xl bg-crimson-alert/15 border border-crimson-alert/30 flex items-center justify-center text-crimson-alert shadow-[0_0_15px_rgba(255,23,68,0.25)]">
            <AlertTriangle className="h-8 w-8 text-crimson-alert" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-foreground font-sans tracking-tight">
              Interface Error
            </h2>
            <p className="text-xs text-muted-foreground font-mono leading-relaxed">
              {this.state.error?.message || 'An unexpected rendering error occurred.'}
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
            className="font-mono text-xs gap-2 py-2"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Page
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
