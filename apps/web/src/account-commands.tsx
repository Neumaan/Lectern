import { Command, Dialog, DialogContent, DialogTitle } from "@acme/ui";

type CommandProps = {
  links: { href: string; label: string }[];
  label: string;
  onOpenChange: (open: boolean) => void;
};

export default function AccountCommands({ links, label, onOpenChange }: CommandProps) {
  const items = links.map(({ href, label: name }) => ({
    id: href,
    label: name,
    onSelect: () => window.location.assign(href),
  }));
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="p-2" showCloseButton={false}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <Command items={items} label={label} />
      </DialogContent>
    </Dialog>
  );
}
