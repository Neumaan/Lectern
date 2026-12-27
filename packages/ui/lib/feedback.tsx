import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";
import { useUiLabels } from "./ui-kit.tsx";
import { cn } from "./utils.ts";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-skeleton", className)}
      data-slot="skeleton"
      {...props}
    />
  );
}

export function Spinner({ label, className }: { label?: string; className?: string }) {
  const labels = useUiLabels();
  return (
    <output className={cn("inline-flex items-center gap-2", className)} data-slot="spinner">
      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
      <span className="sr-only">{label ?? labels.loading}</span>
    </output>
  );
}
