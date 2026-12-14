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
    // Direct deterministic toggle between Light and Dark based on active resolved theme
    if (isDarkMode) {
      setUserPreference('light');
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

  // 1. Segmented control variant (ideal for mobile menu or settings panel)
  if (variant === 'segmented') {
    return (
      <div
        className={cn(
          "inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] shadow-2xs",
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
              ? "bg-white text-[#0F172A] shadow-xs font-bold"
              : "text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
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
              ? "bg-[#0F172A] dark:bg-cyan-400 text-white dark:text-slate-950 shadow-xs font-bold"
              : "text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          )}
        >
          <Moon className={cn("h-3.5 w-3.5", userPreference === 'dark' ? "text-white dark:text-slate-950" : "text-cyan-600 dark:text-cyan-400")} />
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
              ? "bg-white dark:bg-[#111827] text-[#0F172A] dark:text-[#F8FAFC] shadow-xs font-bold"
              : "text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          )}
        >
          <Laptop className="h-3.5 w-3.5 text-[#64748B] dark:text-[#94A3B8]" />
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
            ? 'Switch to Light Mode (right-click for options)'
            : 'Switch to Dark Mode (right-click for options)'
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
          aria-label={`Toggle theme (currently ${isDarkMode ? 'dark' : 'light'} mode)`}
          aria-haspopup="true"
          aria-expanded={isOpen}
          className={cn(
            "rounded-full inline-flex items-center justify-center transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/70 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#090D16]",
            buttonSizeClasses,
            isHeroOverlay
              ? "bg-[#0B0D13]/85 hover:bg-[#1C2130] text-[#F3F5F8] border border-violet-500/30 backdrop-blur-xl shadow-xs"
              : "text-[#0F172A] dark:text-[#F8FAFC] bg-[#F8FAFC] dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-[#334155] shadow-2xs"
          )}
        >
          {userPreference === 'system' ? (
            <Laptop className={cn(iconSizes, "text-cyan-700 dark:text-cyan-400")} />
          ) : isDarkMode ? (
            <Moon className={cn(iconSizes, "text-cyan-400")} />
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
          className="absolute right-0 mt-2 w-44 rounded-2xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#334155] shadow-xl py-1.5 z-50 text-xs font-semibold focus:outline-none animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] border-b border-[#E2E8F0] dark:border-[#1E293B]">
            Appearance
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('light')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] cursor-pointer",
              userPreference === 'light' ? "text-cyan-700 dark:text-cyan-400 font-bold" : "text-[#475569] dark:text-[#CBD5E1]"
            )}
          >
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-amber-500" />
              <span>Light Mode</span>
            </div>
            {userPreference === 'light' && <Check className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('dark')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] cursor-pointer",
              userPreference === 'dark' ? "text-cyan-700 dark:text-cyan-400 font-bold" : "text-[#475569] dark:text-[#CBD5E1]"
            )}
          >
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
              <span>Dark Mode</span>
            </div>
            {userPreference === 'dark' && <Check className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectPreference('system')}
            className={cn(
              "w-full px-3 py-2 text-left flex items-center justify-between transition-colors hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] cursor-pointer",
              userPreference === 'system' ? "text-cyan-700 dark:text-cyan-400 font-bold" : "text-[#475569] dark:text-[#CBD5E1]"
            )}
          >
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8]" />
              <span>Match System</span>
            </div>
            {userPreference === 'system' && <Check className="h-3.5 w-3.5 text-cyan-700 dark:text-cyan-400" />}
          </button>
        </div>
      )}
    </div>
  );
}
