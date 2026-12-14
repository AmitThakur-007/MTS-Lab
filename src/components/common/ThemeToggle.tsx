import React, { useState, useRef, useEffect } from 'react';
import { Sun, Moon, Laptop, Check } from 'lucide-react';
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
  const { userPreference, setUserPreference, effectiveTheme, isFestivalEnforced } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isDarkMode = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';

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
    if (isFestivalEnforced) return;
    // Direct toggle sequence: Light -> Dark -> System
    if (userPreference === 'light') {
      setUserPreference('dark');
    } else if (userPreference === 'dark') {
      setUserPreference('system');
    } else {
      setUserPreference('light');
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

  // 1. Segmented control variant (ideal for mobile menu or settings panel)
  if (variant === 'segmented') {
    return (
      <div
        className={cn(
          "inline-flex items-center p-1 rounded-xl bg-[var(--surface-secondary)] dark:bg-[#1C2130] border border-[var(--border-default)] shadow-2xs",
          className
        )}
        role="group"
        aria-label="Theme mode switcher"
      >
        <button
          type="button"
          onClick={() => handleSelectPreference('light')}
          disabled={isFestivalEnforced}
          aria-pressed={userPreference === 'light'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
            userPreference === 'light'
              ? "bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs font-bold"
              : "text-[var(--text-secondary)] dark:text-[#9AA3B2] hover:text-[var(--text-primary)] dark:hover:text-[#F3F5F8]"
          )}
        >
          <Sun className="h-3.5 w-3.5 text-amber-500" />
          <span>Light</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPreference('dark')}
          disabled={isFestivalEnforced}
          aria-pressed={userPreference === 'dark'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
            userPreference === 'dark'
              ? "bg-[var(--accent-primary)] text-white shadow-xs font-bold"
              : "text-[var(--text-secondary)] dark:text-[#9AA3B2] hover:text-[var(--text-primary)] dark:hover:text-[#F3F5F8]"
          )}
        >
          <Moon className={cn("h-3.5 w-3.5", userPreference === 'dark' ? "text-white" : "text-violet-500 dark:text-[#A78BFA]")} />
          <span>Dark</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectPreference('system')}
          disabled={isFestivalEnforced}
          aria-pressed={userPreference === 'system'}
          className={cn(
            "flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
            userPreference === 'system'
              ? "bg-[var(--surface-primary)] dark:bg-[#161A26] text-[var(--text-primary)] dark:text-[#F3F5F8] shadow-xs font-bold"
              : "text-[var(--text-secondary)] dark:text-[#9AA3B2] hover:text-[var(--text-primary)] dark:hover:text-[#F3F5F8]"
          )}
        >
          <Laptop className="h-3.5 w-3.5 text-[var(--text-muted)] dark:text-[#9AA3B2]" />
          <span>Auto</span>
        </button>
      </div>
    );
  }

  // 2. Button with Dropdown option (for header and top bars)
  return (
    <div className={cn("relative inline-block text-left", className)} ref={dropdownRef}>
      <Tooltip
        content={
          isFestivalEnforced
            ? 'Festival theme active (Admin enforced)'
            : isDarkMode
            ? `Theme: ${userPreference.toUpperCase()} (Switch theme)`
            : `Theme: ${userPreference.toUpperCase()} (Switch theme)`
        }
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
          aria-label={`Toggle theme (currently ${userPreference} mode)`}
          aria-haspopup="true"
          aria-expanded={isOpen}
          className={cn(
            "rounded-full inline-flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2",
            buttonSizeClasses,
            isHeroOverlay
              ? "bg-[#0B0D13]/85 hover:bg-[#1C2130] text-[#F3F5F8] border border-violet-500/30 backdrop-blur-xl shadow-xs"
              : "text-[var(--text-primary)] dark:text-[#F3F5F8] bg-[var(--surface-secondary)] dark:bg-[#1C2130] hover:bg-[var(--surface-hover)] dark:hover:bg-[#242A3D] border border-[var(--border-default)] shadow-2xs"
          )}
        >
          {userPreference === 'system' ? (
            <Laptop className={cn(iconSizes, "text-indigo-500 dark:text-[#A78BFA]")} />
          ) : isDarkMode ? (
            <Moon className={cn(iconSizes, "text-violet-500 dark:text-[#A78BFA]")} />
          ) : (
            <Sun className={cn(iconSizes, "text-amber-500")} />
          )}
          <span className="hidden xl:inline capitalize font-semibold tracking-tight text-xs">
            {userPreference === 'system' ? 'System' : isDarkMode ? 'Dark' : 'Light'}
          </span>
        </button>
      </Tooltip>

      {/* Accessible Dropdown menu */}
      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className="absolute right-0 mt-2 w-44 rounded-2xl bg-[var(--modal-surface)] dark:bg-[#161A26] border border-[var(--border-default)] shadow-xl py-1.5 z-50 text-xs font-semibold focus:outline-none animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
            Appearance
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('light')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--surface-hover)] cursor-pointer",
              userPreference === 'light' ? "text-[var(--accent-hover)] dark:text-[#A78BFA] font-bold" : "text-[var(--text-secondary)] dark:text-[#9AA3B2]"
            )}
          >
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-amber-500" />
              <span>Light Mode</span>
            </div>
            {userPreference === 'light' && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[#A78BFA]" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('dark')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--surface-hover)] cursor-pointer",
              userPreference === 'dark' ? "text-[var(--accent-hover)] dark:text-[#A78BFA] font-bold" : "text-[var(--text-secondary)] dark:text-[#9AA3B2]"
            )}
          >
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-[#A78BFA]" />
              <span>Dark Mode</span>
            </div>
            {userPreference === 'dark' && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[#A78BFA]" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('system')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[var(--surface-hover)] cursor-pointer",
              userPreference === 'system' ? "text-[var(--accent-hover)] dark:text-[#A78BFA] font-bold" : "text-[var(--text-secondary)] dark:text-[#9AA3B2]"
            )}
          >
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-indigo-500 dark:text-[#A78BFA]" />
              <span>Match System</span>
            </div>
            {userPreference === 'system' && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[#A78BFA]" />}
          </button>
        </div>
      )}
    </div>
  );
}
