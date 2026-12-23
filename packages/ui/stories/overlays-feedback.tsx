import { FileText } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  Command,
  CommandDialog,
  CommandEmpty,
  CommandEntry,
  CommandGroup,
  CommandInput,
  CommandList,
  CommandRoot,
  CommandSeparator,
  CommandShortcut,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Progress,
  Skeleton,
  Spinner,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastRoot,
  ToastTitle,
  ToastViewport,
  useToastManager,
} from "../index.ts";

export function ToastTrigger() {
  const manager = useToastManager();
  return (
    <>
      <Button
        onClick={() => manager.add({ title: "Published", description: "Revision 1 is live." })}
        variant="outline"
      >
        Show toast
      </Button>
      <ToastViewport>
        {manager.toasts.map((item) => (
          <ToastRoot key={item.id} toast={item}>
            <ToastContent>
              <ToastTitle />
              <ToastDescription />
              <ToastClose className="w-fit">Dismiss</ToastClose>
            </ToastContent>
          </ToastRoot>
        ))}
      </ToastViewport>
    </>
  );
}

function CommandExamples() {
  const items = [{ id: "new", label: "New Slides deck", onSelect: () => {} }];
  return (
    <>
      <CommandDialog items={items} label="Quick commands" trigger={<Button variant="outline">Commands</Button>} />
      <Command items={items} label="Command palette" />
      <CommandRoot label="Composable command palette">
        <CommandInput aria-label="Filter palette" placeholder="Filter actions..." />
        <CommandList>
          <CommandEmpty>No matching actions.</CommandEmpty>
          <CommandGroup heading="Workspace">
            <CommandEntry value="Create deck">
              Create deck
              <CommandShortcut>N</CommandShortcut>
            </CommandEntry>
          </CommandGroup>
          <CommandSeparator />
        </CommandList>
      </CommandRoot>
    </>
  );
}

function AlertAndEmptyExamples() {
  return (
    <>
      <Alert title="Saved revision" variant="success">
        Changes saved under manual publishing.
      </Alert>
      <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-4 text-sm">
        <div>
          <AlertTitle>Review pending</AlertTitle>
          <AlertDescription>Guest edits wait for owner approval.</AlertDescription>
        </div>
        <AlertAction>
          <Button size="sm" variant="outline">
            Review
          </Button>
        </AlertAction>
      </div>
      <Empty
        description="Create a Slides deck to start working."
        icon={<FileText aria-hidden="true" className="size-6" />}
        title="No artifacts yet"
      />
      <div className="flex flex-col items-center rounded-lg border border-dashed border-border bg-surface p-6 text-center">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileText aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>No drafts</EmptyTitle>
          <EmptyDescription>Start from a blank canvas.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm">New draft</Button>
        </EmptyContent>
      </div>
    </>
  );
}

function StatusExamples() {
  return (
    <>
      <AlertAndEmptyExamples />
      <Progress label="Export progress" value={60} />
      <Progress label="Preparing assets" value={null} />
      <Skeleton className="h-6 w-48" />
      <Spinner label="Loading workspace" />
    </>
  );
}

export function FeedbackBlock() {
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <CommandExamples />
      <StatusExamples />
    </div>
  );
}
