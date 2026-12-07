import React from 'react';
import { cn } from '@/lib/utils';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  shimmer?: boolean;
}

export function Skeleton({ className, shimmer = true, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'rounded-md bg-[var(--skeleton-bg)] transition-colors motion-reduce:animate-none',
        shimmer ? 'motion-safe:animate-pulse' : '',
        className
      )}
      {...props}
    />
  );
}

export default Skeleton;
