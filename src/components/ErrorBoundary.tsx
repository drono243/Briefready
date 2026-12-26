import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureClientException } from '../lib/monitoring.ts';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    captureClientException(error, { source: 'react.boundary', componentStack: true });
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="min-h-screen w-full bg-bg text-ink flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-[460px] rounded-[24px] border border-line bg-surface p-8 space-y-5 text-center">
          <h1 className="type-display text-[28px] leading-[34px] text-ink">
            Something went wrong
          </h1>
          <p className="text-[14px] leading-[21px] text-ink-2">
            BriefReady hit an unexpected screen error. Your saved browser projects were not
            removed. Reload the page to continue.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium cursor-pointer transition-opacity duration-150 hover:opacity-90"
            >
              Reload page
            </button>
            <a
              href="/"
              className="h-[44px] px-5 rounded-full border border-line-strong text-ink text-[14px] font-medium inline-flex items-center justify-center transition-colors duration-150 hover:bg-surface-sunk"
            >
              Back to home
            </a>
          </div>
        </div>
      </main>
    );
  }
}
