import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Filled buttons darken with a filter, so a page's own background colour keeps working on hover
        default:
          "bg-primary text-primary-foreground border border-transparent hover:brightness-95 active:brightness-90",
        destructive:
          "bg-destructive text-destructive-foreground border border-transparent hover:brightness-95 active:brightness-90",
        // The others tint whatever background they sit on (inset shadow), for the same reason
        outline:
          "border border-input bg-transparent hover:shadow-[inset_0_0_0_100vmax_hsl(var(--foreground)/0.05)] active:shadow-[inset_0_0_0_100vmax_hsl(var(--foreground)/0.09)]",
        secondary:
          "border border-border bg-secondary text-secondary-foreground hover:shadow-[inset_0_0_0_100vmax_hsl(var(--foreground)/0.05)] active:shadow-[inset_0_0_0_100vmax_hsl(var(--foreground)/0.09)]",
        ghost:
          "border border-transparent hover:shadow-[inset_0_0_0_100vmax_hsl(var(--foreground)/0.06)] active:shadow-[inset_0_0_0_100vmax_hsl(var(--foreground)/0.1)]",
        link: "text-primary underline-offset-4 hover:underline active:opacity-80",
      },
      size: {
        // @replit changed sizes
        default: "min-h-10 px-4 py-2",
        sm: "min-h-8 rounded-md px-4 text-xs",
        lg: "min-h-10 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
