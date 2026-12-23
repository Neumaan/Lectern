import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/empty#api-reference
export function EmptyHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex max-w-sm flex-col items-center gap-1.5", className)}
      data-slot="empty-header"
      {...props}
    />
  );
}

const emptyMediaVariants = cva(
  "mb-3 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "text-muted-foreground",
        icon: "size-10 rounded-lg bg-muted text-foreground [&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function EmptyMedia({
  className,
  variant = "default",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      className={cn(emptyMediaVariants({ variant: variant ?? "default" }), className)}
      data-slot="empty-media"
      data-variant={variant ?? "default"}
      {...props}
    />
  );
}

export function EmptyTitle({ className, children, ...props }: ComponentProps<"h3">) {
  return (
    <h3 className={cn("text-base font-semibold text-foreground", className)} data-slot="empty-title" {...props}>
      {children}
    </h3>
  );
}

export function EmptyDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("mt-1 max-w-sm text-sm text-muted-foreground", className)}
      data-slot="empty-description"
      {...props}
    />
  );
}

export function EmptyContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("mt-4 flex flex-col items-center gap-2", className)} data-slot="empty-content" {...props} />
  );
}

export function Empty({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface p-8 text-center",
        className,
      )}
      data-slot="empty"
    >
      {icon !== undefined && <div className="mb-3 text-muted-foreground">{icon}</div>}
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action !== undefined && <div className="mt-4">{action}</div>}
    </div>
  );
}
