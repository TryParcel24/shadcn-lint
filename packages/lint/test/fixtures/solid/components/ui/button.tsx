// A Solid v2 component: props stay a proxy, read as `props.class`, and
// `omit` hands everything else to the element.
import { cn } from "@/lib/utils"
import { cva, type VariantProps } from "class-variance-authority"
import type { JSX } from "@solidjs/web"
import { omit } from "solid-js"

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-lg text-sm font-medium",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        outline: "border-border bg-background hover:bg-muted",
        ghost: "hover:bg-muted hover:text-foreground",
      },
      size: {
        default: "h-8 gap-1.5 px-2.5",
        sm: "h-7 gap-1 px-2",
        lg: "h-9 gap-1.5 px-3",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>

function Button(props: ButtonProps) {
  const rest = omit(props, "class", "variant", "size")
  return (
    <button
      data-slot="button"
      class={cn(
        buttonVariants({ variant: props.variant, size: props.size }),
        props.class
      )}
      {...rest}
    />
  )
}

export { Button, buttonVariants }
