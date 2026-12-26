import { Component, lazy, Suspense, type ReactNode } from 'react';

import type { OpeningProps } from './opening';

/** Loaded only when it will play, so every other start does without the drawing library. */
const Opening = lazy(() => import('./opening').then((m) => ({ default: m.Opening })));

/** The opening is decoration: if it breaks, the app opens without it. */
class Harmless extends Component<{ onBroken: () => void; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  componentDidCatch() {
    this.props.onBroken();
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

export function AppOpening(props: OpeningProps) {
  return (
    <Harmless onBroken={props.onDone}>
      <Suspense fallback={null}><Opening {...props} /></Suspense>
    </Harmless>
  );
}
