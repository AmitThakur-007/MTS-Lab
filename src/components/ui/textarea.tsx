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
          "flex field-sizing-content min-h-16 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-2 text-base text-[var(--ink)] transition-colors outline-none placeholder:text-[var(--ink-3)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-[1px] read-only:bg-[var(--raised)] read-only:text-[var(--ink-2)] read-only:border-[var(--line)] disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:border-[var(--line)] disabled:text-[var(--ink-3)] aria-invalid:border-[var(--bad)] md:text-sm",
          className,
          hasLightBg && !hasDarkBg && "mts-input-surface",
          hasDarkText && !hasDarkVariantText && "text-[var(--ink)]",
          hasFocusWhite && !hasDarkFocus && "focus:bg-[var(--surface)]",
          hasLightBorder && !hasDarkBorder && "border-[var(--line-strong)]",
          !hasDarkPlaceholder && "placeholder:text-[var(--ink-3)]"
        )
      )}
      {...props}
    />
  )
}

export { Textarea }
