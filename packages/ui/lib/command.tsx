import * as Parts from "@ui-sdk/react/command";
import { ChevronLeft, ChevronRight, Loader2, Search } from "lucide-react";
import { useMemo, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { Button } from "./button.tsx";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { cn, focusRingClass, menuItemClass, overlaySurfaceClass } from "./utils.ts";

// Source: https://ui-sdk.dev/docs/react/components/command#api-reference
export { CommandPage } from "@ui-sdk/react/command";

/** Runs `onSelect`, busy while its promise is open, or opens `items` as a page. Ids are unique across pages. */
export type CommandItem = {
  id: string;
  label: string;
  keywords?: string[];
  /** Keys that run it from any page, such as "mod+e". */
  shortcut?: string;
} & ({ onSelect: () => unknown; items?: never } | { items: readonly CommandItem[]; onSelect?: never });

const commandInputClass = cn(
  "mb-2 flex h-9 w-full rounded-md border border-border bg-surface-elevated px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base",
  "text-foreground placeholder:text-muted-foreground",
  focusRingClass,
);

export function CommandRoot({
  className,
  label,
  onKeyDown,
  ...props
}: ComponentProps<typeof Parts.Command> & { label?: string }) {
  const labels = useUiLabels();
  return (
    <Parts.Command
      aria-label={label}
      className={cn("w-full min-w-0 max-w-md overflow-hidden p-2", overlaySurfaceClass, className)}
      data-slot="command"
      onKeyDown={(event) => {
        // An Escape that cleared the search or went back a page must not also close a dialog around it.
        if (event.key === "Escape" && event.nativeEvent.defaultPrevented) event.stopPropagation();
        onKeyDown?.(event);
      }}
      pendingAnnouncement={labels.loading}
      render={<fieldset />}
      {...props}
    />
  );
}

export function CommandInput({ className, ...props }: ComponentProps<typeof Parts.CommandInput>) {
  const labels = useUiLabels();
  return (
    <div
      className="mb-2 flex h-9 items-center gap-2 rounded-md border border-border bg-surface-elevated px-3 pointer-coarse:h-11"
      data-slot="command-input-wrapper"
    >
      <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <Parts.CommandInput
        aria-label={labels.searchCommands}
        className={cn(
          "flex h-full w-full bg-transparent py-1 text-sm pointer-coarse:text-base text-foreground placeholder:text-muted-foreground outline-none disabled:cursor-not-allowed disabled:text-disabled-foreground",
          className,
        )}
        data-slot="command-input"
        {...props}
      />
    </div>
  );
}

export function CommandList({ className, ...props }: ComponentProps<typeof Parts.CommandList>) {
  return (
    <Parts.CommandList
      className={cn("max-h-72 overflow-y-auto overflow-x-hidden", className)}
      data-slot="command-list"
      {...props}
    />
  );
}

/** Place it outside `CommandList`, which may hold only commands and groups. */
export function CommandEmpty({ className, ...props }: ComponentProps<typeof Parts.CommandEmpty>) {
  return (
    <Parts.CommandEmpty
      className={cn("text-sm text-muted-foreground data-[empty]:px-2.5 data-[empty]:py-2", className)}
      data-slot="command-empty"
      {...props}
    />
  );
}

type GroupContent = { heading?: ReactNode; children?: ReactNode };
type CommandGroupProps = Omit<ComponentProps<typeof Parts.CommandGroup>, "children"> & GroupContent;

export function CommandGroup({ className, heading, children, ...props }: CommandGroupProps) {
  return (
    <Parts.CommandGroup
      className={cn("overflow-hidden p-1 text-foreground", className)}
      data-slot="command-group"
      {...props}
    >
      {heading !== undefined && <CommandGroupLabel>{heading}</CommandGroupLabel>}
      {children}
    </Parts.CommandGroup>
  );
}

export function CommandGroupLabel({ className, ...props }: ComponentProps<typeof Parts.CommandGroupLabel>) {
  return (
    <Parts.CommandGroupLabel
      className={cn("px-2.5 py-1.5 text-xs font-medium text-muted-foreground", className)}
      data-slot="command-group-label"
      {...props}
    />
  );
}

export function CommandEntry({ className, children, ...props }: ComponentProps<typeof Parts.CommandItem>) {
  return (
    <Parts.CommandItem className={cn(menuItemClass, className)} data-slot="command-item" {...props}>
      {(state) => (
        <>
          {typeof children === "function" ? children(state) : children}
          {state.pending && <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />}
        </>
      )}
    </Parts.CommandItem>
  );
}

export function CommandItemText({ className, ...props }: ComponentProps<typeof Parts.CommandItemText>) {
  return (
    <Parts.CommandItemText
      className={cn("[&_mark]:bg-transparent [&_mark]:text-inherit [&_mark]:underline", className)}
      data-slot="command-item-text"
      {...props}
    />
  );
}

export function CommandSeparator({ className, ...props }: ComponentProps<typeof Parts.CommandSeparator>) {
  return (
    <Parts.CommandSeparator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      data-slot="command-separator"
      {...props}
    />
  );
}

export function CommandShortcut({ className, ...props }: ComponentProps<typeof Parts.CommandShortcut>) {
  return (
    <Parts.CommandShortcut
      className={cn("ms-auto text-xs tracking-widest text-muted-foreground", className)}
      data-slot="command-shortcut"
      {...props}
    />
  );
}

function toCommandData(item: CommandItem): Parts.CommandDataItem {
  const { id, items, onSelect: _onSelect, ...rest } = item;
  return { ...rest, value: id, ...(items && { items: items.map(toCommandData) }) };
}

function withPages(items: readonly CommandItem[]): CommandItem[] {
  return items.flatMap((item) => [item, ...withPages(item.items ?? [])]);
}

function DataEntry({ items, ...command }: Parts.CommandDataItem) {
  return (
    <CommandEntry {...command}>
      <CommandItemText />
      {command.shortcut && <CommandShortcut />}
      {items && <ChevronRight aria-hidden="true" className="ms-auto size-4 rtl:-scale-x-100" />}
    </CommandEntry>
  );
}

/** The way back for someone without a keyboard, and the name of the page they are on. */
function PageHeader({ onBack, title }: { onBack: () => void; title: string }) {
  const labels = useUiLabels();
  return (
    <div className="relative mb-2 flex min-h-8 items-center justify-center px-20 pointer-coarse:min-h-11">
      <Button className="absolute start-0 pointer-coarse:h-11" onClick={onBack} size="sm" variant="ghost">
        <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        {labels.back}
      </Button>
      <span className="truncate text-sm font-medium">{title}</span>
    </div>
  );
}

/** Runs the chosen item, then calls `onDone` once any promise it returned settles. */
function useItemRunner(items: readonly CommandItem[], onDone: (() => void) | undefined) {
  const root = useRef<HTMLDivElement>(null);
  const finishAfter = async (work: Promise<unknown>) => {
    await work;
    // The palette may have been closed, and even opened again, while the command ran.
    if (root.current) onDone?.();
  };
  const runItem = (id: string) => {
    const chosen = withPages(items).find((item) => item.id === id);
    const result = chosen?.onSelect?.();
    return result instanceof Promise ? finishAfter(result) : onDone?.();
  };
  return { root, runItem };
}

export function Command({
  label,
  items,
  placeholder,
  onDone,
}: {
  label: string;
  items: readonly CommandItem[];
  placeholder?: string;
  onDone?: () => void;
}) {
  const labels = useUiLabels();
  const prompt = placeholder ?? labels.searchCommands;
  const { root, runItem } = useItemRunner(items, onDone);
  const [controller] = useState(Parts.createCommandController);
  const [pages, setPages] = useState<string[]>([]);
  const page = withPages(items).find((item) => item.id === pages.at(-1));
  const data = useMemo(() => items.map(toCommandData), [items]);
  return (
    <CommandRoot
      controller={controller}
      items={data}
      label={label}
      onAction={runItem}
      onPagesChange={setPages}
      ref={root}
    >
      {page && <PageHeader onBack={() => controller.pop() && controller.focus()} title={page.label} />}
      <Parts.CommandInput aria-label={prompt} className={commandInputClass} placeholder={prompt} />
      <CommandEmpty>{labels.noCommands}</CommandEmpty>
      <CommandList>
        {(state) =>
          state.items.map((entry) =>
            typeof entry === "string" || "type" in entry ? null : <DataEntry key={entry.value} {...entry} />,
          )
        }
      </CommandList>
    </CommandRoot>
  );
}

export function CommandDialog({
  trigger,
  label,
  items,
  closeOnSelect = true,
}: {
  trigger: ReactElement;
  label: string;
  items: readonly CommandItem[];
  closeOnSelect?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger render={trigger} />
      <DialogContent className="p-2" showCloseButton={false}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <Command items={items} label={label} onDone={() => closeOnSelect && setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
