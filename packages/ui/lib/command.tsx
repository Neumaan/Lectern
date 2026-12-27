import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass, menuItemClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui.shadcn.com/docs/components/base/command#api-reference
export type CommandItem = { id: string; label: string; onSelect: () => void };

const commandInputClass = cn(
  "mb-2 flex h-9 w-full rounded-md border border-border bg-surface-elevated px-3 py-1 text-sm",
  "text-foreground placeholder:text-muted-foreground",
  focusRingClass,
);

const commandItemClass = cn(
  menuItemClass,
  "data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground",
);

export function CommandRoot({ className, ...props }: ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      className={cn("w-full max-w-md overflow-hidden p-2", overlaySurfaceClass, className)}
      data-slot="command"
      {...props}
    />
  );
}

export function CommandInput({ className, ...props }: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      className="mb-2 flex h-9 items-center gap-2 rounded-md border border-border bg-surface-elevated px-3"
      data-slot="command-input-wrapper"
    >
      <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <CommandPrimitive.Input
        className={cn(
          "flex h-full w-full bg-transparent py-1 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:cursor-not-allowed disabled:text-disabled-foreground",
          className,
        )}
        data-slot="command-input"
        {...props}
      />
    </div>
  );
}

export function CommandList({ className, ...props }: ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      className={cn("max-h-72 overflow-y-auto overflow-x-hidden", className)}
      data-slot="command-list"
      {...props}
    />
  );
}

export function CommandEmpty({ className, ...props }: ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      className={cn("px-2.5 py-2 text-sm text-muted-foreground", className)}
      data-slot="command-empty"
      {...props}
    />
  );
}

export function CommandGroup({ className, ...props }: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      className={cn(
        "overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground",
        className,
      )}
      data-slot="command-group"
      {...props}
    />
  );
}

export function CommandEntry({ className, ...props }: ComponentProps<typeof CommandPrimitive.Item>) {
  return <CommandPrimitive.Item className={cn(commandItemClass, className)} data-slot="command-item" {...props} />;
}

export function CommandSeparator({ className, ...props }: ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      aria-hidden="true"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      data-slot="command-separator"
      role="presentation"
      {...props}
    />
  );
}

export function CommandShortcut({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("ms-auto text-xs tracking-widest text-muted-foreground", className)}
      data-slot="command-shortcut"
      {...props}
    />
  );
}

export function Command({
  label,
  items,
  placeholder,
}: {
  label: string;
  items: readonly CommandItem[];
  placeholder?: string;
}) {
  const labels = useUiLabels();
  const prompt = placeholder ?? labels.searchCommands;
  return (
    <CommandRoot label={label}>
      <CommandPrimitive.Input aria-label={prompt} className={commandInputClass} placeholder={prompt} />
      <CommandPrimitive.List className="max-h-72 overflow-y-auto">
        <CommandEmpty>{labels.noCommands}</CommandEmpty>
        {items.map((item) => (
          <CommandEntry key={item.id} onSelect={item.onSelect} value={item.label}>
            {item.label}
          </CommandEntry>
        ))}
      </CommandPrimitive.List>
    </CommandRoot>
  );
}

export function CommandDialog({
  trigger,
  label,
  items,
}: {
  trigger: ReactElement;
  label: string;
  items: readonly CommandItem[];
}) {
  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogContent className="p-2" showCloseButton={false}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <Command items={items} label={label} />
      </DialogContent>
    </Dialog>
  );
}
