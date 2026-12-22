import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface FirestoreErrorBoundaryProps {
  children: ReactNode;
}

interface FirestoreErrorBoundaryState {
  hasError: boolean;
  friendlyMessage: string;
}

function extractFriendlyErrorMessage(error: Error): string {
  const raw = error?.message || '';
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string };
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
        return 'Your account does not have permission to access this cloud data. Sign in with an authorized account or continue in offline mode.';
      }
      if (lower.includes('unavailable') || lower.includes('network') || lower.includes('offline')) {
        return 'Cloud sync is temporarily unavailable. Your local data is safe on this device.';
      }
      return 'We encountered an unexpected cloud sync error. Reload the workspace to continue safely.';
    }
  } catch {
    // Non-JSON error message; fall through to friendly message.
  }

  return 'Something went wrong while loading the workspace. Reload to recover safely.';
}

export class FirestoreErrorBoundary extends Component<
  FirestoreErrorBoundaryProps,
  FirestoreErrorBoundaryState
> {
  public state: FirestoreErrorBoundaryState = {
    hasError: false,
    friendlyMessage: '',
  };

  public static getDerivedStateFromError(error: Error): FirestoreErrorBoundaryState {
    return {
      hasError: true,
      friendlyMessage: extractFriendlyErrorMessage(error),
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Workspace error boundary caught an error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, friendlyMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f0f7ff] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-[2rem] border border-sky-200/80 bg-white/95 backdrop-blur-xl p-6 shadow-xl text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-slate-900">Workspace Interrupted</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {this.state.friendlyMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
