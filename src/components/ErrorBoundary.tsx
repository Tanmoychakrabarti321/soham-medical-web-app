import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Pathoz ErrorBoundary:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let parsedError: { error?: string; operationType?: string; path?: string } | null = null;
    try {
      parsedError = JSON.parse(this.state.message);
    } catch {
      parsedError = null;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f7f8] p-6">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8">
          <p className="text-xs font-semibold text-rose-700">Pathoz Error</p>
          <h1 className="mt-2 text-xl font-bold text-slate-900">
            Unable to complete request
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {parsedError?.error
              ? `${parsedError.error} (${parsedError.operationType ?? 'operation'} on ${parsedError.path ?? 'database'})`
              : this.state.message}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }
}
