import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string };
        if (parsed.error) {
          friendly = parsed.error;
        }
      } catch {
        // Not JSON
      }

      return (
        <div className="min-h-screen bg-[#F1F2F4] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E1E3E5] rounded-xl p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#D72C0D] shrink-0 mt-0.5" />
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-[#1A1C1E]">
                  Something went wrong
                </h2>
                <p className="text-sm text-[#616A75] break-words">{friendly}</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#008060] text-white text-sm font-medium hover:bg-[#006E52] transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reload SeedShop
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
