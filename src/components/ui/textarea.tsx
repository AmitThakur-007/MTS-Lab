import * as React from "react"

import { cn } from "@/lib/utils"
import { sanitizeInputClassName } from "./input"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={sanitizeInputClassName(
        cn(
          "flex field-sizing-content min-h-16 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-2 text-base text-[var(--ink)] transition-colors outline-none placeholder:text-[var(--ink-3)] hover:border-[var(--ink-2)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-[1px] read-only:bg-[var(--raised)] read-only:text-[var(--ink-2)] read-only:border-[var(--line)] read-only:hover:border-[var(--line)] disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:border-[var(--line)] disabled:text-[var(--ink-3)] aria-invalid:border-[var(--bad)] aria-invalid:focus-visible:outline-[var(--bad)] md:text-sm",
          className
        )
      )}
      {...props}
    />
  )
}

export { Textarea }
