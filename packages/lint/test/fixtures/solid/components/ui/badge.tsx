// Typed through Component<Props>, its axes imported from ./types, and
// its classes looked up by prop: no variant factory.
import { cn } from "@/lib/utils"
import type { JSX } from "@solidjs/web"
import type { Component } from "solid-js"

import type { BadgeSize, BadgeTone } from "./types"

type BadgeProps = JSX.HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone
  size?: BadgeSize
}

const tones: Record<BadgeTone, string> = {
  info: "bg-primary text-primary-foreground",
  success: "bg-secondary text-secondary-foreground",
  danger: "bg-destructive text-white",
}

const sizes: Record<BadgeSize, string> = {
  sm: "h-5 px-1.5 text-xs",
  md: "h-6 px-2 text-sm",
}

export const Badge: Component<BadgeProps> = (props) => (
  <span
    {...props}
    class={cn(
      "inline-flex items-center rounded-full font-medium",
      tones[props.tone ?? "info"],
      sizes[props.size ?? "md"],
      props.class
    )}
  />
)
