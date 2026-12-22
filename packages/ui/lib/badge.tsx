import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/badge#api-reference
export const badgeVariants = cva("inline-flex items-center rounded-full border", {
  variants: {
    variant: {
      default: "border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground",
      secondary: "border-transparent bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground",
      destructive:
        "border-transparent bg-destructive px-2.5 py-0.5 text-xs font-medium text-destructive-foreground",
      outline: "border-border bg-transparent px-2.5 py-0.5 text-xs font-medium text-foreground",
      ghost:
        "border-transparent bg-transparent px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-accent hover:text-accent-foreground",
      link: "border-transparent bg-transparent px-2.5 py-0.5 text-xs font-medium text-link underline-offset-4 hover:text-link-hover hover:underline",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export type BadgeProps = ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ variant }), className)}
      data-slot="badge"
      data-variant={variant}
      {...props}
    />
  );
}
