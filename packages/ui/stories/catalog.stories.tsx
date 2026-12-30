import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { defaultPublicContent, formatCopy } from "@acme/config";
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  AspectRatio,
  Attachment,
  Avatar,
  Badge,
  Breadcrumb,
  Bubble,
  Calendar,
  Card,
  Carousel,
  Chart,
  CodeBlock,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  DataTable,
  DatePicker,
  DirectionProvider,
  Item,
  Kbd,
  Marker,
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
  Message,
  MessageScroller,
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  Pagination,
  Questionnaire,
  Resizable,
  ScrollArea,
  Separator,
  Sidebar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Trace,
  Typography,
} from "../index.ts";

function DisplayEntries() {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar alt="Harsh" fallback="HT" />
        <Badge>Manual publishing</Badge>
        <Kbd>Ctrl+K</Kbd>
        <Marker author="ai">AI draft</Marker>
        <Marker author="guest">Guest note</Marker>
        <Attachment meta="2.1 MB" name="brief.pdf" />
        <Bubble tone="guest">Standalone guest bubble</Bubble>
      </div>
      <Card>
        <Typography variant="h3">Revision history</Typography>
        <Separator className="my-3" />
        <Item>Revision 1 — Published</Item>
        <CodeBlock code='{"appName":"Lectern"}' language="json" />
      </Card>
      <AspectRatio ratio={16 / 9}>
        <div className="flex size-full items-center justify-center bg-surface text-sm text-muted-foreground">
          Slide frame
        </div>
      </AspectRatio>
    </>
  );
}

function DateExamples() {
  const [date, setDate] = useState(new Date(2026, 11, 12));
  const picker = {
    month: date.getMonth() + 1,
    year: date.getFullYear(),
    selectedDay: date.getDate(),
    onSelectDay: (_day: number, next: Date) => setDate(next),
  };
  return (
    <div className="flex flex-wrap items-start gap-4">
      <Calendar {...picker} />
      <DatePicker {...picker} />
    </div>
  );
}

function RecipeEntries() {
  const [page, setPage] = useState(1);
  return (
    <>
      <Tabs defaultValue="data">
        <TabsList>
          <TabsTrigger value="data">Data</TabsTrigger>
          <TabsTrigger value="nav">Navigation</TabsTrigger>
        </TabsList>
        <TabsContent value="data">
          <DataTable
            caption="Artifact catalog"
            columns={[
              { key: "key", label: "Key" },
              { key: "label", label: "Label" },
            ]}
            rows={[{ key: "slides", label: "Slides" }]}
          />
        </TabsContent>
        <TabsContent value="nav">
          <Pagination onPageChange={setPage} page={page} totalPages={3} />
        </TabsContent>
      </Tabs>
      <DateExamples />
      <Carousel items={[<div key="1">Slide 1</div>, <div key="2">Slide 2</div>]} label="Slides" />
      <Chart
        series={[
          { label: "Owner", value: 12 },
          { label: "Slate", value: 8 },
          { label: "Taupe", value: 5 },
        ]}
        title="Usage"
      />
    </>
  );
}

function LayoutAndMessages() {
  return (
    <>
      <Accordion>
        <AccordionItem value="item-1">
          <AccordionHeader>
            <AccordionTrigger>What is an Artifact?</AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel>A saved work product with its own revision history.</AccordionPanel>
        </AccordionItem>
      </Accordion>
      <Collapsible>
        <CollapsibleTrigger>More details</CollapsibleTrigger>
        <CollapsiblePanel>Additional context.</CollapsiblePanel>
      </Collapsible>
      <div className="flex gap-4">
        <Sidebar label="Deck outline">Outline</Sidebar>
        <Resizable end={<div>Preview</div>} start={<ScrollArea className="h-24">Notes</ScrollArea>} />
      </div>
      <MessageScroller>
        <Message sender="AI" tone="ai">
          Draft outline ready.
        </Message>
        <Message sender="Guest" tone="guest">
          Looks crisp.
        </Message>
      </MessageScroller>
      <Questionnaire onAnswer={() => {}} options={["Concise", "Detailed"]} question="Choose tone" />
      <Trace steps={[{ id: "1", label: "Validate settings", status: "done" }]} />
    </>
  );
}

export function CatalogShowcase() {
  return (
    <DirectionProvider direction="ltr">
      <div className="grid gap-6">
        <Breadcrumb items={[{ label: "Workspace", href: "#workspace" }, { label: "Q4 Review" }]} />
        <Menubar>
          <MenubarMenu>
            <MenubarTrigger>File</MenubarTrigger>
            <MenubarContent>
              <MenubarItem>
                New deck
                <MenubarShortcut>Ctrl+N</MenubarShortcut>
              </MenubarItem>
              <MenubarSeparator />
              <MenubarCheckboxItem checked>Show grid</MenubarCheckboxItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>
        <NavigationMenu>
          <NavigationMenuList className="flex gap-4">
            <NavigationMenuItem>
              <NavigationMenuLink href="#slides">Slides</NavigationMenuLink>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>
        <DisplayEntries />
        <RecipeEntries />
        <LayoutAndMessages />
      </div>
    </DirectionProvider>
  );
}

const meta = { title: "Catalog/Data Navigation and Recipes", component: CatalogShowcase } satisfies Meta<
  typeof CatalogShowcase
>;
export default meta;
const labels = defaultPublicContent.uiLabels;

async function selectNextYear(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const trigger = canvas
    .getAllByRole("button", { name: "Dec 12, 2026" })
    .find((button) => button.getAttribute("aria-haspopup") === "dialog");
  if (!trigger) throw new Error("Missing date picker trigger");
  await userEvent.click(trigger);
  const picker = within(await within(document.body).findByRole("dialog"));
  await userEvent.click(picker.getByRole("button", { name: labels.nextMonth }));
  await userEvent.click(picker.getByRole("button", { name: "Jan 5, 2027" }));
  await waitFor(() => expect(trigger).toHaveFocus());
  await expect(trigger).toHaveTextContent("Jan 5, 2027");
}

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await selectNextYear(canvasElement);
    await expect(canvas.getByText("1 / 2")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: labels.next }));
    await waitFor(() => expect(canvas.getByText("2 / 2")).toBeVisible());
    await expect(canvas.getByRole("button", { name: labels.next })).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(canvas.getByRole("tab", { name: "Navigation" }));
    await expect(canvas.getByText(formatCopy(labels.pageOfTotal, { page: 1, totalPages: 3 }))).toBeVisible();
    const pagination = within(canvas.getByRole("navigation", { name: labels.pagination }));
    await userEvent.click(pagination.getByRole("button", { name: labels.next }));
    await expect(canvas.getByText(formatCopy(labels.pageOfTotal, { page: 2, totalPages: 3 }))).toBeVisible();
    const accordionTrigger = canvas.getByRole("button", { name: "What is an Artifact?" });
    await userEvent.click(accordionTrigger);
    await waitFor(() => expect(canvas.getByText(/saved work product/i)).toBeVisible());
    const collapsibleTrigger = canvas.getByRole("button", { name: "More details" });
    await userEvent.click(collapsibleTrigger);
    await waitFor(() => expect(canvas.getByText("Additional context.")).toBeVisible());
    await waitFor(async () => {
      const bars = canvasElement.querySelectorAll("[data-slot='chart'] path[fill^='var(--chart-']");
      await expect(Array.from(bars, (bar) => bar.getAttribute("fill"))).toEqual([
        "var(--chart-1)",
        "var(--chart-2)",
        "var(--chart-3)",
      ]);
    });
  },
};
