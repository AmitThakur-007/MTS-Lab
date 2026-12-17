import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface HorizontalScrollStripProps {
  children: React.ReactNode;
  ariaLabel: string;
  itemCount: number;
  className?: string;
  trackClassName?: string;
  testId?: string;
  showProgressBar?: boolean;
  scrollStepRatio?: number;
}

/**
 * Accessible horizontal scroll strip supporting native smartphone/tablet touch swipe,
 * trackpad scroll, mouse drag-to-scroll (with click threshold protection), Prev/Next controls,
 * and a restrained scroll progress indicator without page-level horizontal overflow.
 */
export function HorizontalScrollStrip({
  children,
  ariaLabel,
  itemCount,
  className,
  trackClassName,
  testId,
  showProgressBar = true,
  scrollStepRatio = 0.8,
}: HorizontalScrollStripProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    isPointerDown: boolean;
    startX: number;
    startScrollLeft: number;
    hasDragged: boolean;
    pointerId: number | null;
  }>({
    isPointerDown: false,
    startX: 0,
    startScrollLeft: 0,
    hasDragged: false,
    pointerId: null,
  });

  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const overflowing = maxScroll > 4;
    setIsOverflowing(overflowing);
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(el.scrollLeft < maxScroll - 4);
    setScrollProgress(overflowing ? Math.min(1, Math.max(0, el.scrollLeft / maxScroll)) : 0);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      const handleResize = () => updateScrollState();
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
      }
      return;
    }

    const observer = new ResizeObserver(() => {
      updateScrollState();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateScrollState, itemCount]);

  const scrollByDirection = useCallback(
    (direction: -1 | 1) => {
      const el = trackRef.current;
      if (!el) return;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const step = Math.max(240, Math.round(el.clientWidth * scrollStepRatio));
      el.scrollBy({
        left: direction * step,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    },
    [scrollStepRatio]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only enable drag-to-scroll for mouse pointers so native touch swipe stays smooth
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = trackRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    dragStateRef.current = {
      isPointerDown: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      hasDragged: false,
      pointerId: e.pointerId,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.isPointerDown || e.pointerType !== 'mouse') return;
    const el = trackRef.current;
    if (!el) return;

    const deltaX = e.clientX - state.startX;
    if (!state.hasDragged && Math.abs(deltaX) > 6) {
      state.hasDragged = true;
      setIsDragging(true);
    }
    if (state.hasDragged) {
      el.scrollLeft = state.startScrollLeft - deltaX;
    }
  };

  const handlePointerUpOrCancel = () => {
    dragStateRef.current.isPointerDown = false;
    if (dragStateRef.current.hasDragged) {
      window.setTimeout(() => {
        dragStateRef.current.hasDragged = false;
        setIsDragging(false);
      }, 40);
    } else {
      setIsDragging(false);
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.hasDragged) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollByDirection(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollByDirection(-1);
    }
  };

  return (
    <div className={cn('relative w-full max-w-full min-w-0', className)}>
      <div className="relative">
        {isOverflowing && (
          <button
            type="button"
            onClick={() => scrollByDirection(-1)}
            disabled={!canScrollPrev}
            aria-label={`Scroll ${ariaLabel} left`}
            className={cn(
              'hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#E2E8F0] dark:border-[#334155] bg-[#FFFFFF]/95 dark:bg-[#111827]/95 text-[#1E293B] dark:text-[#F8FAFC] shadow-sm transition-all duration-150 absolute -left-3 top-1/2 -translate-y-1/2 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
              canScrollPrev
                ? 'opacity-100 hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B]'
                : 'opacity-0 pointer-events-none'
            )}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <div
          ref={trackRef}
          role="region"
          aria-label={ariaLabel}
          tabIndex={0}
          data-testid={testId}
          onScroll={updateScrollState}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onPointerLeave={handlePointerUpOrCancel}
          onClickCapture={handleClickCapture}
          onKeyDown={handleKeyDown}
          className={cn(
            'flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth motion-reduce:scroll-auto pb-1.5 w-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] rounded-2xl touch-pan-x',
            isOverflowing && (isDragging ? 'cursor-grabbing select-none' : 'md:cursor-grab'),
            trackClassName
          )}
        >
          {children}
        </div>

        {isOverflowing && (
          <button
            type="button"
            onClick={() => scrollByDirection(1)}
            disabled={!canScrollNext}
            aria-label={`Scroll ${ariaLabel} right`}
            className={cn(
              'hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#E2E8F0] dark:border-[#334155] bg-[#FFFFFF]/95 dark:bg-[#111827]/95 text-[#1E293B] dark:text-[#F8FAFC] shadow-sm transition-all duration-150 absolute -right-3 top-1/2 -translate-y-1/2 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
              canScrollNext
                ? 'opacity-100 hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B]'
                : 'opacity-0 pointer-events-none'
            )}
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {showProgressBar && isOverflowing && (
        <div
          aria-hidden="true"
          className="mt-2.5 flex items-center justify-between gap-3"
        >
          <div className="h-1 flex-1 max-w-[180px] rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#111318] dark:bg-[#94A3B8] transition-all duration-150 motion-reduce:transition-none"
              style={{
                width: `${Math.max(24, Math.round(24 + scrollProgress * 76))}%`,
              }}
            />
          </div>
          <div className="flex md:hidden items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollByDirection(-1)}
              disabled={!canScrollPrev}
              aria-label={`Previous ${ariaLabel}`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByDirection(1)}
              disabled={!canScrollNext}
              aria-label={`Next ${ariaLabel}`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
