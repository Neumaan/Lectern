import { Command, Dialog, DialogContent } from "@acme/ui";

type CommandProps = {
  links: { href: string; label: string }[];
  label: string;
  onOpenChange: (open: boolean) => void;
};

/** The command palette of the account pages. The header loads it on first use. */
export default function AccountCommands({ links, label, onOpenChange }: CommandProps) {
  const items = links.map(({ href, label: name }) => ({
    id: href,
    label: name,
    onSelect: () => window.location.assign(href),
  }));
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-label={label} className="p-2" showCloseButton={false}>
        <Command items={items} label={label} />
      </DialogContent>
    </Dialog>
  );
}
