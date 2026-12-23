import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/alert#api-reference
const alertVariants = cva("flex gap-3 rounded-md border p-4 text-sm", {
  variants: {
    variant: {
      info: "border-info-soft-border bg-info-soft-bg text-info-soft-fg",
      success: "border-success-soft-border bg-success-soft-bg text-success-soft-fg",
      warning: "border-warning-soft-border bg-warning-soft-bg text-warning-soft-fg",
      destructive: "border-destructive-soft-border bg-destructive-soft-bg text-destructive-soft-fg",
    },
  },
  defaultVariants: {
    variant: "info",
  },
});

const alertIcons = {
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  destructive: AlertCircle,
} as const;

export function AlertTitle({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("font-medium", className)} data-slot="alert-title" {...props} />;
}

export function AlertDescription({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mt-1", className)} data-slot="alert-description" {...props} />;
}

export function AlertAction({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("ms-auto flex shrink-0 items-center gap-2", className)}
      data-slot="alert-action"
      {...props}
    />
  );
}

export function Alert({
  variant = "info",
  title,
  children,
  className,
}: {
  title: string;
  children?: ReactNode;
  className?: string;
} & VariantProps<typeof alertVariants>) {
  const tone = variant ?? "info";
  const Icon = alertIcons[tone];
  return (
    <div
      className={cn(alertVariants({ variant: tone }), className)}
      data-slot="alert"
      role={tone === "destructive" ? "alert" : "status"}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">{title}</p>
        {children !== undefined && <div className="mt-1">{children}</div>}
      </div>
    </div>
  );
}
