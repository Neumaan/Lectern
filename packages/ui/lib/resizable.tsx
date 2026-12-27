import { GripVertical } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Group, Panel, Separator as ResizableSeparator } from "react-resizable-panels";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/resizable#api-reference
export function ResizablePanelGroup({
  className,
  orientation = "horizontal",
  ...props
}: ComponentProps<typeof Group>) {
  return (
    <Group
      className={cn("flex h-full w-full data-[orientation=vertical]:flex-col", className)}
      data-orientation={orientation}
      data-slot="resizable-panel-group"
      orientation={orientation}
      {...props}
    />
  );
}

export function ResizablePanel({ className, ...props }: ComponentProps<typeof Panel>) {
  return <Panel className={cn("min-w-0", className)} data-slot="resizable-panel" {...props} />;
}

export function ResizableHandle({
  withHandle = false,
  className,
  ...props
}: ComponentProps<typeof ResizableSeparator> & { withHandle?: boolean }) {
  return (
    <ResizableSeparator
      className={cn(
        "relative flex shrink-0 items-center justify-center bg-border transition-colors hover:bg-border-strong",
        "aria-[orientation=vertical]:w-px aria-[orientation=vertical]:cursor-col-resize",
        "aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:cursor-row-resize",
        focusRingClass,
        className,
      )}
      data-slot="resizable-handle"
      {...props}
    >
      {withHandle && (
        <span
          aria-hidden="true"
          className="z-10 flex h-6 w-3 items-center justify-center rounded-sm border border-border bg-surface-elevated text-muted-foreground"
        >
          <GripVertical className="size-3" />
        </span>
      )}
    </ResizableSeparator>
  );
}

export function Resizable({
  start,
  end,
  defaultSplit = 50,
}: {
  start: ReactNode;
  end: ReactNode;
  defaultSplit?: number;
}) {
  const labels = useUiLabels();
  return (
    <ResizablePanelGroup className="rounded-md border border-border" data-slot="resizable">
      <ResizablePanel className="p-3" defaultSize={`${defaultSplit}%`} minSize="20%">
        {start}
      </ResizablePanel>
      <ResizableHandle aria-label={labels.resizePanels} className="aria-[orientation=vertical]:w-2" />
      <ResizablePanel className="p-3" minSize="20%">
        {end}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
