import React, { useState, useEffect, useRef, useMemo, useId } from 'react';
import { Check, ChevronDown, Search, Plus, AlertCircle, RotateCcw, X, Loader2 } from 'lucide-react';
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
          'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
          'hover:border-slate-300 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
          ariaInvalid && 'border-rose-500 dark:border-rose-500 ring-1 ring-rose-500/30',
          disabled && 'opacity-60 cursor-not-allowed',
          triggerClassName
        )}
      >
        <span
          className={cn(
            'truncate text-sm font-semibold min-w-0',
            displayLabel
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-400 dark:text-slate-500 font-medium'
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
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={cn(
              'w-4 h-4 text-slate-400 dark:text-slate-400 transition-transform duration-150',
              open && 'rotate-180 text-blue-600 dark:text-blue-400'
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
            'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
          )}
        >
          <div className="mts-surface-secondary p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 pointer-events-none" />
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
                  'bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500',
                  'border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40'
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
                  className="absolute right-2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2.5 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-900 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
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

          <div className="max-h-[min(300px,42dvh)] overflow-y-auto overscroll-contain divide-y divide-slate-100/80 dark:divide-slate-800/80">
            {loading && options.length === 0 ? (
              <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                <span>Loading catalog options...</span>
              </div>
            ) : filteredOptions.length === 0 && !showCustomOption ? (
              <div className="px-4 py-5 text-center space-y-1">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{emptyMessage}</p>
                {allowCustomValue && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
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
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-100'
                          : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80',
                        isSelected && 'font-bold'
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Check
                          className={cn(
                            'w-4 h-4 shrink-0',
                            isSelected
                              ? 'text-blue-600 dark:text-blue-400 opacity-100'
                              : 'opacity-0'
                          )}
                        />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {(opt.badge || opt.meta) && (
                        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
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
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50/60 dark:bg-slate-800/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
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
