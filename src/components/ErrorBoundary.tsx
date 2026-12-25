import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, ArrowLeft, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  onReset?: () => void;
  showBackHome?: boolean;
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
    console.error('[ErrorBoundary caught exception]:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 sm:p-6 max-w-2xl mx-auto my-8 font-sans antialiased">
          <Card className="mts-surface-card p-6 sm:p-8 rounded-3xl border border-[var(--bad)]/40 bg-[var(--surface)] shadow-xl text-center space-y-5 transition-colors">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 flex items-center justify-center mx-auto text-[var(--bad)] shadow-xs">
              <AlertTriangle className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-[var(--bad)]">
                ERROR RECOVERY
              </span>
              <h2 className="text-lg sm:text-xl font-black text-[var(--ink)]">
                {this.props.fallbackTitle || 'An unexpected interface error occurred.'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] font-medium max-w-md mx-auto leading-relaxed">
                {this.props.fallbackMessage ||
                  'The application caught a rendering exception. Your session remains secure. You can retry this component or return to the dashboard.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
              <Button
                type="button"
                onClick={this.handleReset}
                className="mts-btn-primary h-10 sm:h-11 px-5 sm:px-6 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs sm:text-sm gap-2 shadow-sm cursor-pointer transition-all active:scale-95"
              >
                <RefreshCw className="h-4 w-4" />
                Retry Component
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  window.location.href = '/dashboard';
                }}
                className="mts-btn-secondary h-10 sm:h-11 px-4 sm:px-5 rounded-xl border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)] font-bold text-xs sm:text-sm gap-2 cursor-pointer"
              >
                <Home className="h-4 w-4 text-[var(--ink-2)]" />
                Dashboard Home
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
