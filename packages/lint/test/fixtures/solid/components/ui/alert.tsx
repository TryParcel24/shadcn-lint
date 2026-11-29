// Its variant prop is typed as a string; the lookup it indexes is the
// list of variants.
import { cn } from "@/lib/utils"
import type { JSX } from "@solidjs/web"

interface BaseProps extends JSX.HTMLAttributes<HTMLDivElement> {
  title?: string
}

interface AlertProps extends BaseProps {
  variant?: string
}

const variants = {
  default: "bg-card text-card-foreground",
  destructive: "bg-card text-destructive",
}

export function Alert(props: AlertProps) {
  return (
    <div
      {...props}
      role="alert"
      class={cn(
        "rounded-lg border px-4 py-3 text-sm",
        variants[(props.variant ?? "default") as keyof typeof variants],
        props.class
      )}
    />
  )
}
