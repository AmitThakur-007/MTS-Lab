import React from 'react';

interface ChristmasAnimationErrorBoundaryProps {
  children: React.ReactNode;
}

interface ChristmasAnimationErrorBoundaryState {
  hasError: boolean;
}

/**
 * Dedicated isolation boundary for decorative Christmas viewport animations.
 * If an animation runtime error occurs, only the decorative overlay unmounts;
 * the dashboard, theme provider, and navigation stay fully operational.
 */
export class ChristmasAnimationErrorBoundary extends React.Component<
  ChristmasAnimationErrorBoundaryProps,
  ChristmasAnimationErrorBoundaryState
> {
  constructor(props: ChristmasAnimationErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ChristmasAnimationErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.warn('[CHRISTMAS ANIMATION BOUNDARY] Decorative overlay disabled:', error?.message || 'Unknown error');
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

export default ChristmasAnimationErrorBoundary;
