import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string; operationType?: string };
      if (parsed.error) {
        readable = `Sync notice (${parsed.operationType || 'data'} on ${parsed.path || 'record'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen revi-canvas-bg flex items-center justify-center p-6 text-[#F4F8FF]">
          <div className="revi-glass max-w-md w-full rounded-3xl p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#168BFF]/20 border border-[#42DFFF]/30 flex items-center justify-center text-[#42DFFF]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-semibold">REVI AI Sync Interrupted</h2>
            <p className="text-sm text-[#91A8C5] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#168BFF] to-[#42DFFF] text-[#050B18] font-semibold text-sm shadow-lg shadow-[#168BFF]/25"
            >
              <RefreshCw className="w-4 h-4" />
              Reload REVI AI
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
