import { Component, type ReactNode } from 'react';
import { Button } from './Button';

export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div role="alert" className="flex min-h-60 flex-col items-center justify-center gap-4 p-6 text-center">
        <div>
          <p className="text-lg font-extrabold">This part of the page stopped working</p>
          <p className="mt-1 text-sm text-muted">Reload to return to the live match.</p>
        </div>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    );
  }
}
