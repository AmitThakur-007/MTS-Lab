import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { REPAIRS_PER_PAGE } from '@/lib/pagination';

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  className?: string;
  itemLabel?: string;
  itemsLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  hideNavigationOnSinglePage?: boolean;
  pageSizeOptions?: Array<number | 'ALL'>;
  selectedPageSize?: number | 'ALL';
  onPageSizeChange?: (size: number | 'ALL') => void;
  rangeFormat?: 'dash' | 'to';
  showWhenEmpty?: boolean;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalItems,
  pageSize = REPAIRS_PER_PAGE,
  onPageChange,
  className,
  itemLabel = 'repair',
  itemsLabel = 'repairs',
  compact = false,
  disabled = false,
  hideNavigationOnSinglePage = false,
  pageSizeOptions,
  selectedPageSize,
  onPageSizeChange,
  rangeFormat = 'dash',
  showWhenEmpty = false,
}) => {
  const safeTotalItems = Math.max(0, Math.floor(Number.isFinite(totalItems) ? totalItems : 0));
  const resolvedNumericSize =
    selectedPageSize === 'ALL'
      ? Math.max(1, safeTotalItems || 1)
      : Number.isFinite(pageSize) && pageSize > 0
      ? pageSize
      : REPAIRS_PER_PAGE;
  const safePageSize = Math.max(1, Math.floor(resolvedNumericSize));
  const totalPages = Math.max(1, Math.ceil(safeTotalItems / safePageSize));
  const numericPage = Number.isFinite(currentPage) ? Math.floor(currentPage) : 1;
  const safeCurrentPage = Math.min(Math.max(1, numericPage || 1), totalPages);

  if (safeTotalItems <= 0 && !showWhenEmpty) return null;

  const startItem = safeTotalItems <= 0 ? 0 : (safeCurrentPage - 1) * safePageSize + 1;
  const endItem = safeTotalItems <= 0 ? 0 : Math.min(safeCurrentPage * safePageSize, safeTotalItems);

  // Generate page numbers with smart ellipsis
  const getPageNumbers = (): (number | 'ellipsis')[] => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages: (number | 'ellipsis')[] = [];
    const showLeftEllipsis = safeCurrentPage > 3;
    const showRightEllipsis = safeCurrentPage < totalPages - 2;

    pages.push(1);

    if (showLeftEllipsis) {
      pages.push('ellipsis');
    }

    const start = Math.max(2, safeCurrentPage - 1);
    const end = Math.min(totalPages - 1, safeCurrentPage + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (showRightEllipsis) {
      pages.push('ellipsis');
    }

    pages.push(totalPages);
    return pages;
  };

  const pages = getPageNumbers();
  const isFirstPage = safeCurrentPage <= 1;
  const isLastPage = safeCurrentPage >= totalPages;
  const showNavigationControls = safeTotalItems > 0 && (!hideNavigationOnSinglePage || totalPages > 1);
  const currentSelectValue = selectedPageSize !== undefined ? String(selectedPageSize) : String(safePageSize);

  return (
    <nav
      className={cn(
        "w-full min-w-0 max-w-full flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-white/95 dark:bg-slate-900/95 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xs transition-colors",
        className
      )}
      aria-label="Pagination Navigation"
    >
      {/* Left: Results Counter & Optional Rows-per-Page Selector */}
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 sm:gap-3 min-w-0">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300 text-center sm:text-left select-none tabular-nums">
          {safeTotalItems <= 0 ? (
            <>
              Showing <span className="font-bold text-slate-900 dark:text-white">0</span> of{' '}
              <span className="font-bold text-slate-900 dark:text-white">0</span> {itemsLabel}
            </>
          ) : (
            <>
              Showing <span className="font-bold text-slate-900 dark:text-white">{startItem}</span>
              {rangeFormat === 'to' ? ' to ' : '–'}
              <span className="font-bold text-slate-900 dark:text-white">{endItem}</span> of{' '}
              <span className="font-bold text-slate-900 dark:text-white">{safeTotalItems}</span>{' '}
              {safeTotalItems === 1 ? itemLabel : itemsLabel}
              <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Page {safeCurrentPage} of {totalPages}
              </span>
            </>
          )}
        </div>

        {pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange && (
          <div className="flex items-center gap-1.5 shrink-0">
            <label
              htmlFor="pagination-rows-select"
              className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              Rows:
            </label>
            <select
              id="pagination-rows-select"
              aria-label="Rows per page"
              disabled={disabled}
              value={currentSelectValue}
              onChange={(e) => {
                const val = e.target.value;
                onPageSizeChange(val === 'ALL' ? 'ALL' : Number(val));
              }}
              className="h-9 sm:h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={String(opt)} value={String(opt)}>
                  {opt === 'ALL' ? 'All' : opt}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Right: Pagination Controls */}
      {showNavigationControls && (
      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-center min-w-0 max-w-full">
        {/* First Page */}
        {!compact && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => onPageChange(1)}
            disabled={disabled || isFirstPage}
            aria-label="Go to first page"
            className="hidden sm:inline-flex h-9 w-9 rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-500 cursor-pointer disabled:opacity-45 disabled:border-slate-200 dark:disabled:border-slate-800 disabled:cursor-not-allowed shrink-0"
          >
            <ChevronsLeft className="h-4 w-4 shrink-0" />
          </Button>
        )}

        {/* Previous Page */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(safeCurrentPage - 1)}
          disabled={disabled || isFirstPage}
          aria-label="Go to previous page"
          className="min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-3 rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-500 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:border-slate-200 dark:disabled:border-slate-800 disabled:cursor-not-allowed shrink-0"
        >
          <ChevronLeft className="h-4 w-4 shrink-0 min-[420px]:mr-1" />
          <span className="hidden min-[420px]:inline">Previous</span>
        </Button>

        {/* Numeric Page Buttons */}
        <div className="flex items-center gap-1 flex-wrap justify-center">
          {pages.map((p, idx) => {
            if (p === 'ellipsis') {
              return (
                <span
                  key={`ellipsis-${idx}`}
                  className="px-1 text-slate-400 dark:text-slate-500 text-xs select-none"
                  aria-hidden="true"
                >
                  …
                </span>
              );
            }

            const isCurrent = p === safeCurrentPage;
            return (
              <Button
                key={`page-${p}`}
                type="button"
                variant={isCurrent ? "default" : "outline"}
                size="sm"
                disabled={disabled}
                onClick={() => onPageChange(p)}
                aria-label={`Go to page ${p}`}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 min-w-[40px] sm:min-w-[36px] px-2.5 text-xs font-bold rounded-xl cursor-pointer transition-colors tabular-nums focus-visible:ring-2 focus-visible:ring-cyan-500",
                  isCurrent
                    ? "bg-slate-950 text-white border-slate-950 hover:bg-slate-900 dark:bg-cyan-500 dark:text-slate-950 dark:border-cyan-400 dark:hover:bg-cyan-400 shadow-xs"
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
                )}
              >
                {p}
              </Button>
            );
          })}
        </div>

        {/* Next Page */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(safeCurrentPage + 1)}
          disabled={disabled || isLastPage}
          aria-label="Go to next page"
          className="min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-3 rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-500 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:border-slate-200 dark:disabled:border-slate-800 disabled:cursor-not-allowed shrink-0"
        >
          <span className="hidden min-[420px]:inline">Next</span>
          <ChevronRight className="h-4 w-4 shrink-0 min-[420px]:ml-1" />
        </Button>

        {/* Last Page */}
        {!compact && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => onPageChange(totalPages)}
            disabled={disabled || isLastPage}
            aria-label="Go to last page"
            className="hidden sm:inline-flex h-9 w-9 rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-500 cursor-pointer disabled:opacity-45 disabled:border-slate-200 dark:disabled:border-slate-800 disabled:cursor-not-allowed shrink-0"
          >
            <ChevronsRight className="h-4 w-4 shrink-0" />
          </Button>
        )}
      </div>
      )}
    </nav>
  );
};

export default Pagination;
