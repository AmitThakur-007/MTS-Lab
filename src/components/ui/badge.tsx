import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-[var(--bad)] aria-invalid:text-[var(--bad)] [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-[var(--brand-fill)] text-[var(--on-brand)] [a]:hover:bg-[var(--brand-fill-hover)]",
        secondary:
          "bg-[var(--raised)] text-[var(--ink)] border-[var(--line)] [a]:hover:border-[var(--line-strong)]",
        destructive:
          "bg-[var(--bad-soft)] text-[var(--bad)] border-transparent focus-visible:outline-[var(--bad)] [a]:hover:border-[var(--bad)]",
        outline:
          "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] [a]:hover:bg-[var(--raised)] [a]:hover:text-[var(--ink)]",
        ghost:
          "text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--ink)]",
        link: "text-[var(--brand)] underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
