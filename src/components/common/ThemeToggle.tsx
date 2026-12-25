import React, { useState, useRef, useEffect } from 'react';
import { Sun, Moon, MoonStar, Laptop, Check } from 'lucide-react';
import { useAppTheme, ThemePreference } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

interface ThemeToggleProps {
  className?: string;
  variant?: 'button' | 'segmented' | 'dropdown';
  size?: 'sm' | 'md' | 'lg';
  isHeroOverlay?: boolean;
}

export default function ThemeToggle({
  className,
  variant = 'button',
  size = 'md',
  isHeroOverlay = false,
}: ThemeToggleProps) {
  const {
    userPreference,
    setUserPreference,
    isDarkMode,
    isNightMode,
    supportsAppearanceSwitch,
    isFestivalEnforced,
  } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isAppearanceLocked = isFestivalEnforced && !supportsAppearanceSwitch;

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleToggle = () => {
    if (isAppearanceLocked) return;
    // Deterministic three-mode cycle: Light -> Dark -> Night -> Light
    if (isNightMode) {
      setUserPreference('light');
    } else if (isDarkMode) {
      setUserPreference('night');
    } else {
      setUserPreference('dark');
    }
  };

  const handleSelectPreference = (pref: ThemePreference) => {
    setUserPreference(pref);
    setIsOpen(false);
  };

  const buttonSizeClasses = {
    sm: 'h-9 w-9 p-0 xl:w-auto xl:px-2.5 text-xs gap-1.5',
    md: 'h-10 px-2.5 sm:px-3 text-xs gap-1.5',
    lg: 'h-12 px-4 text-sm gap-2',
  }[size];

  const iconSizes = {
    sm: 'h-3.5 w-3.5',
    md: 'h-4 w-4',
    lg: 'h-4.5 w-4.5',
  }[size];

  const activeModeLabel =
    userPreference === 'system'
      ? 'System'
      : isNightMode
        ? 'Night'
        : isDarkMode
          ? 'Dark'
          : 'Light';

  const nextModeTooltip = isAppearanceLocked
    ? 'Festival theme active (Admin enforced)'
    : isNightMode
      ? isFestivalEnforced
        ? 'Switch to Light Mode (seasonal theme stays active)'
        : 'Switch to Light Mode (right-click for options)'
      : isDarkMode
        ? isFestivalEnforced
          ? 'Switch to Night Mode (seasonal theme stays active)'
          : 'Switch to Night Mode (right-click for options)'
        : isFestivalEnforced
          ? 'Switch to Dark Mode (seasonal theme stays active)'
          : 'Switch to Dark Mode (right-click for options)';

  // 1. Segmented control variant (ideal for mobile menu or settings panel)
  if (variant === 'segmented') {
    return (
      <div
        className={cn(
          "inline-flex flex-wrap items-center p-1 rounded-xl bg-[var(--raised)] border border-[var(--line)] dark:border-[var(--line)]",
          className
        )}
        role="group"
        aria-label="Theme mode switcher"
      >
        <button
          type="button"
          onClick={() => handleSelectPreference('light')}
          disabled={isAppearanceLocked}
          aria-pressed={userPreference === 'light'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50",
            userPreference === 'light'
              ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] font-bold"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <Sun className="h-3.5 w-3.5 text-[var(--warn)]" />
          <span>Light</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPreference('dark')}
          disabled={isAppearanceLocked}
          aria-pressed={userPreference === 'dark'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50",
            userPreference === 'dark'
              ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] font-bold"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <Moon className={cn("h-3.5 w-3.5", userPreference === 'dark' ? "text-[var(--ink)]" : "text-[var(--ink-2)]")} />
          <span>Dark</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPreference('night')}
          disabled={isAppearanceLocked}
          aria-pressed={userPreference === 'night'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50",
            userPreference === 'night'
              ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] font-bold"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <MoonStar className={cn("h-3.5 w-3.5", userPreference === 'night' ? "text-[var(--brand)]" : "text-[var(--ink-2)]")} />
          <span>Night</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPreference('system')}
          disabled={isAppearanceLocked}
          aria-pressed={userPreference === 'system'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50",
            userPreference === 'system'
              ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] font-bold"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <Laptop className="h-3.5 w-3.5 text-[var(--ink-2)]" />
          <span>System</span>
        </button>
      </div>
    );
  }

  // 2. Button with Dropdown option (for header and top bars)
  return (
    <div className={cn("relative inline-block text-left", className)} ref={dropdownRef}>
      <Tooltip
        content={nextModeTooltip}
        side="bottom"
        sideOffset={8}
        disabled={isOpen}
      >
        <button
          type="button"
          onClick={handleToggle}
          onContextMenu={(e) => {
            e.preventDefault();
            setIsOpen(!isOpen);
          }}
          aria-label={`Toggle theme (currently ${activeModeLabel.toLowerCase()} mode)`}
          aria-haspopup="true"
          aria-expanded={isOpen}
          className={cn(
            "rounded-full inline-flex items-center justify-center transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] dark:focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]",
            buttonSizeClasses,
            isHeroOverlay
              ? "bg-black/75 hover:bg-black/90 text-white border border-white/20 backdrop-blur-xl"
              : "text-[var(--ink)] bg-[var(--raised)] dark:bg-[var(--raised)] hover:bg-[var(--surface)] border border-[var(--line)] dark:border-[var(--line)]"
          )}
        >
          {userPreference === 'system' ? (
            <Laptop className={cn(iconSizes, isHeroOverlay ? "text-white" : "text-[var(--ink-2)]")} />
          ) : isNightMode ? (
            <MoonStar className={cn(iconSizes, isHeroOverlay ? "text-white" : "text-[var(--brand)]")} />
          ) : isDarkMode ? (
            <Moon className={cn(iconSizes, isHeroOverlay ? "text-white" : "text-[var(--ink)]")} />
          ) : (
            <Sun className={cn(iconSizes, isHeroOverlay ? "text-white" : "text-[var(--warn)]")} />
          )}
          <span className="hidden xl:inline capitalize font-semibold tracking-tight text-xs">
            {activeModeLabel}
          </span>
        </button>
      </Tooltip>

      {/* Accessible Dropdown menu */}
      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className="absolute right-0 mt-2 w-44 rounded-2xl bg-[var(--modal-surface)] border border-[var(--line)] mts-popover-shadow py-1.5 z-50 text-xs font-semibold focus:outline-none animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--ink-2)] border-b border-[var(--line)]">
            Appearance
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('light')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--raised)] cursor-pointer",
              userPreference === 'light' ? "text-[var(--ink)] font-bold" : "text-[var(--ink-2)]"
            )}
          >
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-[var(--warn)]" />
              <span>Light Mode</span>
            </div>
            {userPreference === 'light' && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('dark')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--raised)] cursor-pointer",
              userPreference === 'dark' ? "text-[var(--ink)] font-bold" : "text-[var(--ink-2)]"
            )}
          >
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-[var(--ink)]" />
              <span>Dark Mode</span>
            </div>
            {userPreference === 'dark' && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('night')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--raised)] cursor-pointer",
              userPreference === 'night' ? "text-[var(--ink)] font-bold" : "text-[var(--ink-2)]"
            )}
          >
            <div className="flex items-center gap-2">
              <MoonStar className="h-4 w-4 text-[var(--brand)]" />
              <span>Night Mode</span>
            </div>
            {userPreference === 'night' && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('system')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--raised)] cursor-pointer",
              userPreference === 'system' ? "text-[var(--ink)] font-bold" : "text-[var(--ink-2)]"
            )}
          >
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-[var(--ink-2)]" />
              <span>Match System</span>
            </div>
            {userPreference === 'system' && <Check className="h-3.5 w-3.5 text-[var(--brand)]" />}
          </button>
        </div>
      )}
    </div>
  );
}
