// Its classes are built from the prop: there is no list to offer.
import { cn } from "@/lib/utils"
import type { JSX } from "@solidjs/web"

export function Chip(props: JSX.HTMLAttributes<HTMLSpanElement> & { variant?: string }) {
  return (
    <span
      {...props}
      class={cn("inline-flex rounded-md", `chip-${props.variant}`, props.class)}
    />
  )
}
