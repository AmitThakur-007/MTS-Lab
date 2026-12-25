import React, { useState, useEffect, useRef, useMemo, useId } from 'react';
import { Check, ChevronDown, Search, Plus, AlertCircle, RotateCcw, X } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { SkeletonRegion } from '@/components/common/SkeletonShapes';
import { cn } from '@/lib/utils';

export interface ComboboxOption {
  value: string;
  label: string;
  keywords?: readonly string[];
  badge?: string;
  meta?: string;
}

interface SearchableCatalogComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly ComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  allowCustomValue?: boolean;
  customLabelPrefix?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  className?: string;
  triggerClassName?: string;
  inputMaxLength?: number;
  clearable?: boolean;
}

export function SearchableCatalogCombobox({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  searchPlaceholder = 'Search...',
  emptyMessage = 'No matching options found',
  loading = false,
  error = null,
  onRetry,
  allowCustomValue = false,
  customLabelPrefix = 'Use model:',
  disabled = false,
  ariaLabel,
  ariaInvalid = false,
  className,
  triggerClassName,
  inputMaxLength = 100,
  clearable = false,
}: SearchableCatalogComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value.toLowerCase() === String(value || '').trim().toLowerCase()),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...options];
    const tokens = q.split(/\s+/).filter(Boolean);
    const startsWith: ComboboxOption[] = [];
    const contains: ComboboxOption[] = [];

    for (const opt of options) {
      const labelLower = opt.label.toLowerCase();
      const haystack = [
        labelLower,
        opt.value.toLowerCase(),
        ...(opt.keywords || []).map((k) => k.toLowerCase()),
      ].join(' ');

      if (tokens.every((t) => haystack.includes(t))) {
        if (labelLower.startsWith(q)) {
          startsWith.push(opt);
        } else {
          contains.push(opt);
        }
      }
    }
    return [...startsWith, ...contains];
  }, [options, query]);

  const trimmedQuery = query.trim().replace(/\s+/g, ' ');
  const showCustomOption = useMemo(() => {
    if (!allowCustomValue || !trimmedQuery) return false;
    return !options.some(
      (opt) =>
        opt.label.toLowerCase() === trimmedQuery.toLowerCase() ||
        opt.value.toLowerCase() === trimmedQuery.toLowerCase()
    );
  }, [allowCustomValue, options, trimmedQuery]);

  const totalNavigableCount = filteredOptions.length + (showCustomOption ? 1 : 0);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleGlobalKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = filteredOptions.findIndex(
        (opt) => opt.value.toLowerCase() === String(value || '').trim().toLowerCase()
      );
      setActiveIndex(idx >= 0 ? idx : 0);
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      }, 20);
      return () => window.clearTimeout(timer);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const commitSelection = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalNavigableCount > 0) {
        setActiveIndex((prev) => (prev + 1) % totalNavigableCount);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalNavigableCount > 0) {
        setActiveIndex((prev) => (prev - 1 + totalNavigableCount) % totalNavigableCount);
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      if (totalNavigableCount > 0) {
        setActiveIndex(totalNavigableCount - 1);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex < filteredOptions.length) {
        commitSelection(filteredOptions[activeIndex].value);
      } else if (showCustomOption && trimmedQuery) {
        commitSelection(trimmedQuery);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const displayLabel = selectedOption ? selectedOption.label : String(value || '').trim();

  return (
    <div ref={containerRef} className={cn('relative w-full min-w-0', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel || placeholder}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-invalid={ariaInvalid}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={cn(
          'mts-input-surface w-full min-h-[44px] h-11 px-3.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer',
          'bg-[var(--raised)] border-[var(--line)]',
          'hover:border-[var(--line-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30',
          ariaInvalid && 'border-[var(--bad)]/50 ring-1 ring-[var(--bad)]/30',
          disabled && 'opacity-60 cursor-not-allowed',
          triggerClassName
        )}
      >
        <span
          className={cn(
            'truncate text-sm font-semibold min-w-0',
            displayLabel
              ? 'text-[var(--ink)]'
              : 'text-[var(--ink-3)] font-medium'
          )}
        >
          {displayLabel || placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {clearable && displayLabel && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setQuery('');
              }}
              className="p-1 rounded-md text-[var(--ink-3)] hover:text-[var(--ink-2)] hover:bg-[var(--line)]"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={cn(
              'w-4 h-4 text-[var(--ink-3)] transition-transform duration-150',
              open && 'rotate-180 text-[var(--info)]'
            )}
          />
        </span>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={cn(
            'mts-modal-surface absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border shadow-xl overflow-hidden',
            'bg-[var(--surface)] border-[var(--line)]'
          )}
        >
          <div className="mts-surface-secondary p-2 border-b border-[var(--line)] bg-[var(--raised)]">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-[var(--ink-3)] absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                maxLength={inputMaxLength}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className={cn(
                  'mts-input-surface w-full min-h-[40px] pl-9 pr-8 py-2 rounded-lg text-sm font-medium',
                  'bg-[var(--surface)] text-[var(--ink)] placeholder:text-[var(--ink-3)]',
                  'border border-[var(--line)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30'
                )}
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 p-1 rounded-md text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2.5 bg-[var(--bad-soft)] border-b border-[var(--bad)]/30 flex items-center justify-between gap-2 text-xs text-[var(--bad)]">
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{error}</span>
              </span>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 font-bold underline underline-offset-2 shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="max-h-[min(300px,42dvh)] overflow-y-auto overscroll-contain divide-y divide-[var(--line)]">
            {loading && options.length === 0 ? (
              <SkeletonRegion
                label="Loading catalog options..."
                ariaLabel="Loading catalog options"
                className="p-2.5 space-y-2 motion-reduce:animate-none"
              >
                <div aria-hidden="true" className="space-y-2">
                  <Skeleton className="h-8 w-full rounded-lg" />
                  <Skeleton className="h-8 w-full rounded-lg" />
                  <Skeleton className="h-8 w-5/6 rounded-lg" />
                  <Skeleton className="h-8 w-3/4 rounded-lg" />
                </div>
              </SkeletonRegion>
            ) : filteredOptions.length === 0 && !showCustomOption ? (
              <div className="px-4 py-5 text-center space-y-1">
                <p className="text-xs font-semibold text-[var(--ink-2)]">{emptyMessage}</p>
                {allowCustomValue && (
                  <p className="text-[11px] text-[var(--ink-3)]">
                    Type a model name above to add a custom entry.
                  </p>
                )}
              </div>
            ) : (
              <>
                {filteredOptions.map((opt, idx) => {
                  const isSelected =
                    opt.value.toLowerCase() === String(value || '').trim().toLowerCase();
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => commitSelection(opt.value)}
                      className={cn(
                        'w-full min-h-[44px] px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer',
                        isActive
                          ? 'bg-[var(--info-soft)] text-[var(--info)]'
                          : 'text-[var(--ink)] hover:bg-[var(--raised)]',
                        isSelected && 'font-bold'
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Check
                          className={cn(
                            'w-4 h-4 shrink-0',
                            isSelected
                              ? 'text-[var(--info)] opacity-100'
                              : 'opacity-0'
                          )}
                        />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {(opt.badge || opt.meta) && (
                        <span className="text-[11px] font-medium text-[var(--ink-3)] shrink-0">
                          {opt.badge || opt.meta}
                        </span>
                      )}
                    </button>
                  );
                })}

                {showCustomOption && (
                  <button
                    ref={(el) => {
                      optionRefs.current[filteredOptions.length] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseEnter={() => setActiveIndex(filteredOptions.length)}
                    onClick={() => commitSelection(trimmedQuery)}
                    className={cn(
                      'w-full min-h-[44px] px-3.5 py-2.5 text-left flex items-center gap-2 text-sm font-semibold transition-colors cursor-pointer',
                      activeIndex === filteredOptions.length
                        ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                        : 'bg-[var(--raised)] text-[var(--ok)] hover:bg-[var(--ok-soft)]'
                    )}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {customLabelPrefix} &ldquo;{trimmedQuery}&rdquo;
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default SearchableCatalogCombobox;
