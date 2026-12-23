import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/item#api-reference
export const itemVariants = cva("flex items-center justify-between gap-3 rounded-md border", {
  variants: {
    variant: {
      default: "border-transparent bg-transparent",
      outline: "border-border",
      muted: "border-transparent bg-muted",
    },
    size: {
      default: "px-3 py-2 text-sm",
      sm: "px-2.5 py-1.5 text-xs",
      xs: "gap-2 px-2 py-1 text-xs",
    },
  },
  defaultVariants: {
    variant: "outline",
    size: "default",
  },
});

export type ItemProps = ComponentProps<"div"> & VariantProps<typeof itemVariants>;

export function Item({ className, variant = "outline", size = "default", ...props }: ItemProps) {
  return (
    <div
      className={cn(itemVariants({ variant, size }), className)}
      data-size={size}
      data-slot="item"
      data-variant={variant}
      {...props}
    />
  );
}

export function ItemGroup({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-2", className)} data-slot="item-group" {...props} />;
}

export function ItemSeparator({ className, ...props }: ComponentProps<"hr">) {
  return (
    <hr className={cn("my-1 border-0 border-t border-border", className)} data-slot="item-separator" {...props} />
  );
}

const itemMediaVariants = cva("flex shrink-0 items-center justify-center text-foreground", {
  variants: {
    variant: {
      default: "bg-transparent",
      icon: "size-8 rounded-sm border border-border bg-muted [&_svg]:size-4",
      image: "size-10 overflow-hidden rounded-sm [&_img]:size-full [&_img]:object-cover",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export function ItemMedia({
  className,
  variant = "default",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      className={cn(itemMediaVariants({ variant }), className)}
      data-slot="item-media"
      data-variant={variant}
      {...props}
    />
  );
}

export function ItemContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", className)} data-slot="item-content" {...props} />
  );
}

export function ItemTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex items-center gap-2 text-sm leading-snug font-medium text-foreground", className)}
      data-slot="item-title"
      {...props}
    />
  );
}

export function ItemDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("line-clamp-2 text-xs leading-normal text-muted-foreground", className)}
      data-slot="item-description"
      {...props}
    />
  );
}

export function ItemActions({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex shrink-0 items-center gap-2", className)} data-slot="item-actions" {...props} />;
}

export function ItemHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex basis-full items-center justify-between gap-2", className)}
      data-slot="item-header"
      {...props}
    />
  );
}

export function ItemFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex basis-full items-center justify-between gap-2", className)}
      data-slot="item-footer"
      {...props}
    />
  );
}
