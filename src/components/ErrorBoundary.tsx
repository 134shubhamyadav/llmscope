import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('LLMScope UI ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090A0F] text-[#F3F4F8] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#11131B] border border-[#EF4444]/35 rounded-[10px] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#EF4444]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-base font-semibold">LLMScope Render Error</h1>
            </div>
            <p className="text-xs text-[#C4CBD9] leading-relaxed">
              An unexpected error interrupted this view. Telemetry collection on the backend
              continues unaffected.
            </p>
            <div className="p-3 bg-[#0B0D13] border border-white/[0.08] rounded-[7px] font-mono text-xs text-[#FCA5A5] break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 px-4 inline-flex items-center gap-2 text-xs font-medium bg-[#7C6FF7] hover:bg-[#6B5CE7] text-white rounded-[7px] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
