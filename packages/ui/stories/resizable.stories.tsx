import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Button,
  createResizableController,
  Message,
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  Typography,
} from "../index.ts";

function SlidePreview() {
  return (
    <div className="m-4 flex aspect-video items-center rounded-md border border-border bg-surface-elevated p-4">
      <Typography variant="h3">Q4 revenue grew 18%</Typography>
    </div>
  );
}

function SlideAboveNotes() {
  return (
    <ResizablePanelGroup orientation="vertical">
      <ResizablePanel aria-label="Slide" defaultSize={70} minSize={30} render={<section />} tabIndex={0}>
        <SlidePreview />
      </ResizablePanel>
      <ResizableHandle aria-label="Resize speaker notes" withHandle />
      <ResizablePanel minSize={15}>
        <p className="p-4 text-sm">Thank the renewals team before the next Slide.</p>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

function ChatBesideDeck() {
  const [controller] = useState(createResizableController);
  const toggleChat = () => controller.expand("story-chat") || controller.collapse("story-chat");
  return (
    <ResizablePanelGroup autoSaveId="story-workspace" controller={controller}>
      <ResizablePanel collapsible defaultSize={35} id="story-chat" minSize={25}>
        <div className="grid gap-3 p-4">
          <Message sender="Harsh">Make the revenue Slide shorter.</Message>
          <Message sender="AI" tone="ai">
            I cut it to one headline.
          </Message>
        </div>
      </ResizablePanel>
      <ResizableHandle aria-label="Resize chat" withHandle />
      <ResizablePanel id="story-deck" minSize={40}>
        <Button className="mx-4 mt-4" onClick={toggleChat} variant="outline">
          Show or hide chat
        </Button>
        <SlidePreview />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

const meta = {
  title: "Resizable/Layouts",
  decorators: (Story) => (
    <div className="h-96 overflow-hidden rounded-md border border-border">
      <Story />
    </div>
  ),
} satisfies Meta;
export default meta;

export const Workspace: StoryObj = { render: () => <ChatBesideDeck /> };

export const VerticalSplit: StoryObj = { render: () => <SlideAboveNotes /> };

export const NestedGroups: StoryObj = {
  render: () => (
    <ResizablePanelGroup>
      <ResizablePanel defaultSize={30} minSize={20}>
        <p className="p-4 text-sm">Q4 revenue, Renewals, Plan for Q1</p>
      </ResizablePanel>
      <ResizableHandle aria-label="Resize outline" />
      <ResizablePanel minSize={40}>
        <SlideAboveNotes />
      </ResizablePanel>
    </ResizablePanelGroup>
  ),
};

export const FixedWidthSidebar: StoryObj = {
  render: () => (
    <ResizablePanelGroup>
      <ResizablePanel data-testid="sidebar" defaultSize="200px" maxSize="240px" minSize="160px">
        <p className="p-4 text-sm">Q4 revenue, Renewals, Plan for Q1</p>
      </ResizablePanel>
      <ResizableHandle aria-label="Resize outline" />
      <ResizablePanel>
        <SlidePreview />
      </ResizablePanel>
    </ResizablePanelGroup>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const width = () => Math.round(canvas.getByTestId("sidebar").getBoundingClientRect().width);
    await waitFor(() => expect(width()).toBe(200));
    canvas.getByRole("separator", { name: "Resize outline" }).focus();
    await userEvent.keyboard("{Home}");
    await waitFor(() => expect(width()).toBe(160));
    await userEvent.keyboard("{End}");
    await waitFor(() => expect(width()).toBe(240));
  },
};
