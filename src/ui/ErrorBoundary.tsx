import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
};

type State = {
  error: Error | null;
};

/**
 * Top-level error boundary required by AGENT_BUILD_SPEC.md §19 Phase 1
 * ("Tooling, design tokens, shell, routing, PWA, and error boundary").
 *
 * Catches render errors anywhere in the routed tree and shows a recovery
 * screen instead of a blank white page. Does not log error details to any
 * remote analytics service (per the no-analytics/no-logs privacy rules).
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Local-only diagnostic output; never sent anywhere.
    console.error('Unhandled UI error', error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ error: null });
    window.location.assign('/');
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="error-boundary" role="alert">
        <h1>Something went wrong</h1>
        <p>
          The page hit an unexpected error. Your local data is unaffected. Try reloading, and if
          it keeps happening, use Settings → Help.
        </p>
        <button type="button" onClick={this.handleReload}>
          Reload Spliter
        </button>
        {import.meta.env.DEV && <pre>{error.stack ?? error.message}</pre>}
      </div>
    );
  }
}
