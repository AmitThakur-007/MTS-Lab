import * as React from "react"

import { cn } from "@/lib/utils"
import { sanitizeInputClassName } from "./input"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  const hasFocusWhite = className?.includes('focus:bg-white');
  const hasDarkFocus = className?.includes('dark:focus:bg-');
  const hasLightBg = className?.includes('bg-white') || className?.includes('bg-slate-50') || className?.includes('bg-slate-100') || className?.includes('bg-gray-50') || className?.includes('bg-gray-100') || className?.includes('bg-zinc-50');
  const hasDarkBg = className?.includes('dark:bg-');
  const hasLightBorder = className?.includes('border-slate-200') || className?.includes('border-slate-100') || className?.includes('border-gray-200') || className?.includes('border-gray-100');
  const hasDarkBorder = className?.includes('dark:border-');
  const hasDarkPlaceholder = className?.includes('dark:placeholder:');
  const hasDarkText = className?.includes('text-slate-900') || className?.includes('text-slate-800') || className?.includes('text-slate-950') || className?.includes('text-black') || className?.includes('text-gray-900') || className?.includes('text-gray-800');
  const hasDarkVariantText = className?.includes('dark:text-');

  return (
    <textarea
      data-slot="textarea"
      className={sanitizeInputClassName(
        cn(
          "flex field-sizing-content min-h-16 w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-2 text-base text-[var(--text-primary)] transition-colors outline-none placeholder:text-[var(--text-muted)] focus-visible:border-[var(--accent-primary)] focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
          className,
          hasLightBg && !hasDarkBg && "mts-input-surface",
          hasDarkText && !hasDarkVariantText && "text-[var(--text-primary)]",
          hasFocusWhite && !hasDarkFocus && "focus:bg-[var(--surface-primary)]",
          hasLightBorder && !hasDarkBorder && "border-[var(--border-default)]",
          !hasDarkPlaceholder && "placeholder:text-[var(--text-muted)]"
        )
      )}
      {...props}
    />
  )
}

export { Textarea }
