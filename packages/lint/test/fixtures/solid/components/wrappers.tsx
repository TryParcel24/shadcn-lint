// Wrappers in Solid v2's idioms. Each says where `class` goes.
import { cn } from "@/lib/utils"
import type { ComponentProps as ElementProps } from "@solidjs/web"
import { merge, omit, type ComponentProps } from "solid-js"

import { Button } from "@/components/ui/button"
import * as UI from "@/components/ui/button"

// Reads props.class and hands it on.
export function SaveButton(props: ComponentProps<typeof Button>) {
  return <Button {...props} class={cn("w-full", props.class)} />
}

// Defaults merged in front of the props; the spread carries class.
export function OutlineButton(props: ComponentProps<typeof Button>) {
  const merged = merge({ variant: "outline" as const }, props)
  return <Button {...merged} />
}

// omit takes another prop out; class still goes through the spread.
export function LabeledButton(
  props: ComponentProps<typeof Button> & { label: string }
) {
  const rest = omit(props, "label")
  return <Button {...rest}>{props.label}</Button>
}

// Through a namespace import.
export function NamespaceButton(props: ComponentProps<typeof UI.Button>) {
  return <UI.Button {...props} />
}

// Not a wrapper: class is taken out and replaced.
export function FixedButton(props: ComponentProps<typeof Button>) {
  const rest = omit(props, "class")
  return <Button {...rest} class="w-full" />
}

// Not a wrapper: class lands on a plain element.
export function Section(props: ElementProps<"section">) {
  return <section {...props} class={cn("mx-auto max-w-4xl", props.class)} />
}

// Reads props.class into its own class, with no spread.
export function GhostButton(props: ComponentProps<typeof Button>) {
  return <Button variant="ghost" class={cn("w-full", props.class)} />
}

// Reads class off the merged props.
export function MergedButton(props: ComponentProps<typeof Button>) {
  const merged = merge({ size: "sm" as const }, props)
  return <Button size={merged.size} class={merged.class} />
}
