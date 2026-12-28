import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "group/badge inline-flex w-fit shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2.5 py-0.5 font-label text-label-sm transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-primary text-on-primary",
        secondary: "bg-sand text-on-sand",
        destructive: "border border-danger-border bg-danger-soft text-on-danger-soft",
        success: "border border-success-border bg-success-soft text-on-success-soft",
        warning: "border border-warning-border bg-warning-soft text-on-warning-soft",
        outline: "border border-border text-on-surface",
        ghost: "text-secondary-text hover:bg-surface-muted",
        link: "text-primary underline-offset-4 hover:underline",
      },
      numeric: {
        true: "min-w-6 px-1.5 font-mono text-mono-sm tabular-nums",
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
  numeric = false,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant, numeric, className }))}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
