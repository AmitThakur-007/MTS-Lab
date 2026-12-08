import * as React from "react"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

import { cn } from "@/lib/utils"

function isTouchHoverSuppressed(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches
}

let lastTouchTimestamp = 0
let touchListenerRegistered = false

function ensureGlobalTouchTracker() {
  if (touchListenerRegistered || typeof window === "undefined") return
  touchListenerRegistered = true
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType === "touch") {
        lastTouchTimestamp = Date.now()
      }
    },
    { passive: true, capture: true }
  )
}

function TooltipProvider({
  delay = 200,
  closeDelay = 80,
  timeout = 400,
  ...props
}: TooltipPrimitive.Provider.Props) {
  React.useEffect(() => {
    ensureGlobalTouchTracker()
  }, [])

  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      closeDelay={closeDelay}
      timeout={timeout}
      {...props}
    />
  )
}

export type TooltipSide = "top" | "bottom" | "left" | "right"
export type TooltipAlign = "start" | "center" | "end"

export interface UnifiedTooltipProps
  extends Omit<TooltipPrimitive.Root.Props, "children"> {
  children: React.ReactNode
  content?: React.ReactNode
  side?: TooltipSide
  align?: TooltipAlign
  sideOffset?: number
  alignOffset?: number
  delayDuration?: number
  closeDelay?: number
  disabled?: boolean
  className?: string
  maxWidth?: number | string
}

function TooltipRootWithTouchGuard({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  disableHoverablePopup = true,
  ...props
}: TooltipPrimitive.Root.Props) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const isControlled = controlledOpen !== undefined
  const resolvedOpen = disabled ? false : isControlled ? controlledOpen : uncontrolledOpen

  const handleOpenChange: TooltipPrimitive.Root.Props["onOpenChange"] = (
    nextOpen,
    eventDetails
  ) => {
    if (disabled) {
      if (!isControlled) setUncontrolledOpen(false)
      return
    }

    if (nextOpen) {
      const reason = eventDetails?.reason
      const recentTouch = Date.now() - lastTouchTimestamp < 750
      if (
        (reason === "trigger-hover" && (isTouchHoverSuppressed() || recentTouch)) ||
        (reason === "trigger-focus" && recentTouch)
      ) {
        return
      }
    }

    if (!isControlled) {
      setUncontrolledOpen(nextOpen)
    }
    onOpenChange?.(nextOpen, eventDetails)
  }

  return (
    <TooltipPrimitive.Root
      data-slot="tooltip"
      open={resolvedOpen}
      onOpenChange={handleOpenChange}
      disabled={disabled}
      disableHoverablePopup={disableHoverablePopup}
      {...props}
    />
  )
}

function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  sideOffset = 8,
  alignOffset = 0,
  delayDuration,
  closeDelay,
  disabled = false,
  className,
  maxWidth,
  ...rootProps
}: UnifiedTooltipProps) {
  // Compound usage fallback: <Tooltip><TooltipTrigger ... /><TooltipContent ... /></Tooltip>
  if (content === undefined) {
    return (
      <TooltipRootWithTouchGuard disabled={disabled} {...rootProps}>
        {children}
      </TooltipRootWithTouchGuard>
    )
  }

  // Empty / disabled declarative tooltip: return children cleanly with zero empty popups
  if (disabled || content === null || content === false || content === "") {
    return <>{children}</>
  }

  let triggerElement: React.ReactElement
  if (React.isValidElement(children) && children.type !== React.Fragment) {
    const childProps = (children.props ?? {}) as { disabled?: boolean; ["aria-label"]?: string }
    if (childProps.disabled) {
      triggerElement = (
        <span
          className="inline-flex shrink-0 align-middle"
          aria-label={
            childProps["aria-label"] ??
            (typeof content === "string" ? content : undefined)
          }
        >
          {children}
        </span>
      )
    } else {
      triggerElement = children
    }
  } else {
    triggerElement = <span className="inline-flex items-center">{children}</span>
  }

  return (
    <TooltipRootWithTouchGuard disabled={disabled} {...rootProps}>
      <TooltipTrigger
        delay={delayDuration}
        closeDelay={closeDelay}
        render={triggerElement}
      />
      <TooltipContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        maxWidth={maxWidth}
        className={className}
      >
        {content}
      </TooltipContent>
    </TooltipRootWithTouchGuard>
  )
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

export interface TooltipContentProps
  extends TooltipPrimitive.Popup.Props,
    Pick<
      TooltipPrimitive.Positioner.Props,
      "align" | "alignOffset" | "side" | "sideOffset"
    > {
  maxWidth?: number | string
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 8,
  align = "center",
  alignOffset = 0,
  maxWidth,
  style,
  children,
  ...props
}: TooltipContentProps) {
  const isLongText =
    typeof children === "string" ? children.length > 42 : false
  const maxWidthValue =
    maxWidth !== undefined
      ? typeof maxWidth === "number"
        ? `${maxWidth}px`
        : maxWidth
      : undefined

  const resolvedStyle: TooltipPrimitive.Popup.Props["style"] =
    maxWidthValue === undefined
      ? style
      : typeof style === "function"
        ? (state) => ({ maxWidth: maxWidthValue, ...style(state) })
        : { maxWidth: maxWidthValue, ...style }

  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={8}
        arrowPadding={6}
        className="isolate z-[80] pointer-events-none"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          style={resolvedStyle}
          className={cn(
            "pointer-events-none z-[80] inline-flex w-fit max-w-[260px] sm:max-w-[280px] origin-(--transform-origin) items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium tracking-wide leading-snug",
            // Light Mode: Dark charcoal-slate tooltip for crisp contrast on light UI
            "bg-[#0F172A] text-white border-slate-800 shadow-md",
            // Dark Mode: Elevated slate surface with crisp border and depth shadow
            "dark:bg-slate-800 dark:text-slate-50 dark:border-slate-700/80 dark:shadow-xl",
            // Multi-line vs single-line label wrapping
            maxWidth !== undefined || isLongText
              ? "whitespace-normal break-words"
              : "whitespace-nowrap",
            // Keyboard shortcut badges inside tooltip
            "has-data-[slot=kbd]:pr-1.5 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-10 **:data-[slot=kbd]:rounded-sm",
            // Subtle, crisp 150ms motion & reduced-motion support
            "duration-150 data-[side=bottom]:slide-in-from-top-1 data-[side=inline-end]:slide-in-from-left-1 data-[side=inline-start]:slide-in-from-right-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 motion-reduce:transition-none motion-reduce:animate-none",
            className
          )}
          {...props}
        >
          {children}
          <TooltipPrimitive.Arrow className="z-10 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-[#0F172A] fill-[#0F172A] dark:bg-slate-800 dark:fill-slate-800 data-[side=bottom]:top-1 data-[side=inline-end]:top-1/2! data-[side=inline-end]:-left-1 data-[side=inline-end]:-translate-y-1/2 data-[side=inline-start]:top-1/2! data-[side=inline-start]:-right-1 data-[side=inline-start]:-translate-y-1/2 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5" />
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

/**
 * Helper for platform-aware keyboard shortcut badge inside unified tooltips.
 */
function TooltipShortcut({
  keys,
  className,
}: {
  keys: string
  className?: string
}) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "ml-1 inline-flex items-center rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-slate-100 border border-white/15 dark:bg-slate-900/80 dark:border-slate-600/70 dark:text-slate-200",
        className
      )}
    >
      {keys}
    </kbd>
  )
}

function getModifierKeyLabel(): "⌘" | "Ctrl" {
  if (typeof navigator === "undefined") return "Ctrl"
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform || navigator.platform || navigator.userAgent || ""
  return /mac|iphone|ipad|ipod/i.test(platform) ? "⌘" : "Ctrl"
}

export {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
  TooltipShortcut,
  getModifierKeyLabel,
}
