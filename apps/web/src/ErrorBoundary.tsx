import { Component, type ReactNode } from 'react';
import { t } from './i18n';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
}

/**
 * Last-resort guard. Error messages and stacks can contain user or model data.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <div className="boundary" role="alert">
        <div className="card">
          <p className="eyebrow">{t('app.boundary.eyebrow')}</p>
          <h1>{t('app.boundary.title')}</h1>
        </div>
      </div>
    );
  }
}
