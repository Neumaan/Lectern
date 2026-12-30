import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn, focusRingClass, touchTargetClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/button#api-reference
// Source: https://base-ui.com/react/components/button#api-reference
export const buttonVariants = cva(
  cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors select-none",
    "disabled:pointer-events-none disabled:bg-disabled-bg disabled:text-disabled-foreground",
    "data-[disabled]:pointer-events-none data-[disabled]:bg-disabled-bg data-[disabled]:text-disabled-foreground",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    focusRingClass,
  ),
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
        outline: "border border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
        destructive: "bg-destructive text-destructive-foreground hover:opacity-90",
        link: "text-link underline-offset-4 hover:text-link-hover hover:underline",
      },
      // The `xs` sizes sit inside other controls, such as inputs, so they stay compact on touch.
      size: {
        xs: "h-6 gap-1 rounded-sm px-2 text-xs",
        sm: cn("h-8 gap-1.5 rounded-sm px-3 text-sm", touchTargetClass),
        default: cn("h-9 px-4 py-2", touchTargetClass),
        lg: cn("h-10 px-6 text-base", touchTargetClass),
        "icon-xs": "size-6 rounded-sm",
        "icon-sm": cn("size-8 rounded-sm", touchTargetClass),
        icon: cn("size-9", touchTargetClass),
        "icon-lg": cn("size-10", touchTargetClass),
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonProps = ButtonPrimitive.Props & VariantProps<typeof buttonVariants>;

export function Button({ className, variant = "default", size = "default", ...props }: ButtonProps) {
  return (
    <ButtonPrimitive className={cn(buttonVariants({ variant, size }), className)} data-slot="button" {...props} />
  );
}
