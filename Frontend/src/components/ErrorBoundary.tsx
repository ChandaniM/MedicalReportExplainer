import { Component, type ReactNode } from 'react';
import { MESSAGES } from '../constants/messages';

/** Catches render errors in its subtree and shows a fallback instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  /** Switches to the fallback UI after a render error. */
  static getDerivedStateFromError() {
    return { hasError: true };
  }

  /** Renders children, or the fallback after an error. */
  render() {
    return this.state.hasError ? <p role="alert">{MESSAGES.ERROR_GENERIC}</p> : this.props.children;
  }
}
