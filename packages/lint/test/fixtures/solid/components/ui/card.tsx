// Solid v2 parts that spread their props first and then set the merged
// class, the order Solid needs so the spread does not replace it.
import { cn } from "@/lib/utils"
import type { JSX } from "@solidjs/web"

function Card(props: JSX.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      data-slot="card"
      class={cn(
        "flex flex-col gap-4 rounded-xl bg-card py-4 text-card-foreground",
        props.class
      )}
    />
  )
}

function CardTitle(props: JSX.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      data-slot="card-title"
      class={cn("text-base font-medium", props.class)}
    />
  )
}

export { Card, CardTitle }
