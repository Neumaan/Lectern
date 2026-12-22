import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import type { ComponentProps } from "react";
import { cn } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/progress#api-reference
// Source: https://base-ui.com/react/components/progress#api-reference
export const ProgressRoot = ProgressPrimitive.Root;

export function ProgressLabel({ className, ...props }: ComponentProps<typeof ProgressPrimitive.Label>) {
  return (
    <ProgressPrimitive.Label
      className={cn("font-medium text-foreground", className)}
      data-slot="progress-label"
      {...props}
    />
  );
}

export function ProgressValue({ className, ...props }: ComponentProps<typeof ProgressPrimitive.Value>) {
  return (
    <ProgressPrimitive.Value
      className={cn("tabular-nums text-muted-foreground", className)}
      data-slot="progress-value"
      {...props}
    />
  );
}

export function ProgressTrack({ className, ...props }: ComponentProps<typeof ProgressPrimitive.Track>) {
  return (
    <ProgressPrimitive.Track
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
      data-slot="progress-track"
      {...props}
    />
  );
}

export function ProgressIndicator({ className, ...props }: ComponentProps<typeof ProgressPrimitive.Indicator>) {
  return (
    <ProgressPrimitive.Indicator
      className={cn(
        "h-full bg-primary transition-all data-[indeterminate]:w-1/3 data-[indeterminate]:animate-pulse",
        className,
      )}
      data-slot="progress-indicator"
      {...props}
    />
  );
}

export function Progress({
  label,
  value,
  className,
}: {
  label: string;
  value: number | null;
  className?: string;
}) {
  return (
    <ProgressPrimitive.Root className={cn("grid gap-1.5", className)} data-slot="progress" value={value}>
      <div className="flex items-center justify-between text-sm">
        <ProgressLabel>{label}</ProgressLabel>
        <ProgressValue />
      </div>
      <ProgressTrack>
        <ProgressPrimitive.Indicator className="h-full bg-primary transition-all" />
      </ProgressTrack>
    </ProgressPrimitive.Root>
  );
}
