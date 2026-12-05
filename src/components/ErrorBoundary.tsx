import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Verdure ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F9F7] text-[#141A16] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E6DF] rounded-xl p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-[#141A16]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#525E56] leading-relaxed">
              Verdure ran into an error while syncing or rendering your journal. Reload the page to continue safely.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors cursor-pointer"
            >
              Reload Verdure
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
