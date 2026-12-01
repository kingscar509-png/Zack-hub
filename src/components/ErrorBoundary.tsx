import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Une erreur inattendue est survenue.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAFAF8] text-[#1F1F1F] dark:bg-[#121212] dark:text-[#E5E5E5] p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 bg-white dark:bg-[#191919] p-6 space-y-4">
            <h1 className="font-display text-xl font-bold">
              Une erreur est survenue
            </h1>
            <p className="text-sm text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70">
              L’application a rencontré un problème lors du chargement des données.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[#FF6B35] text-white text-sm font-semibold hover:bg-[#e85c29] cursor-pointer"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
