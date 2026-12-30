import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronDown, Plus, Send } from "lucide-react";
import { useId, useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Button,
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
  DirectionProvider,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
  buttonVariants,
} from "../index.ts";
import { ChoiceControls, ComposableInputs } from "./forms-controls.tsx";

const variants = ["default", "outline", "secondary", "ghost", "destructive", "link"] as const;
const sizes = ["xs", "sm", "default", "lg", "icon-xs", "icon-sm", "icon", "icon-lg"] as const;

function SubmitExample() {
  const [submitted, setSubmitted] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
      }}
    >
      <Button type="submit">
        <Send aria-hidden="true" data-icon="inline-start" />
        Submit
      </Button>
      <output aria-label="Submission">{submitted ? "Submitted" : ""}</output>
    </form>
  );
}

function ButtonVariantsAndSizes() {
  const savingLabel = useId();
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {variants.map((variant) => (
          <Button key={variant} variant={variant}>
            {variant}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sizes.map((size) => (
          <Button
            key={size}
            aria-label={size.startsWith("icon") ? `Add item (${size})` : undefined}
            size={size}
            variant="outline"
          >
            {size.startsWith("icon") ? <Plus aria-hidden="true" /> : size}
          </Button>
        ))}
        <Button className="rounded-full" variant="outline">
          Rounded
        </Button>
        <SubmitExample />
        <Button aria-labelledby={savingLabel} disabled focusableWhenDisabled variant="secondary">
          <span aria-hidden="true" data-icon="inline-start">
            <Spinner />
          </span>
          <span id={savingLabel}>Saving</span>
        </Button>
        <a className={buttonVariants({ variant: "link", size: "sm" })} href="#docs">
          Documentation
        </a>
      </div>
    </>
  );
}

function ButtonGroupPatterns() {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <ButtonGroup aria-label="Deck actions">
        <ButtonGroupText>Mode</ButtonGroupText>
        <ButtonGroupSeparator />
        <ButtonGroup aria-label="Edit options">
          <Button variant="outline">Edit</Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button aria-label="More actions" size="icon" variant="outline">
                  <ChevronDown aria-hidden="true" />
                </Button>
              }
            />
            <DropdownMenuContent>
              <DropdownMenuItem>Duplicate</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </ButtonGroup>
      </ButtonGroup>
      <ButtonGroup aria-label="Vertical controls" orientation="vertical">
        <Button variant="outline">Top</Button>
        <ButtonGroupSeparator orientation="horizontal" />
        <Button variant="outline">Bottom</Button>
      </ButtonGroup>
      <DirectionProvider direction="rtl">
        <div dir="rtl">
          <ButtonGroup aria-label="RTL actions">
            <Button variant="outline">Start</Button>
            <Button variant="outline">End</Button>
          </ButtonGroup>
        </div>
      </DirectionProvider>
    </div>
  );
}

export function ButtonsShowcase() {
  return (
    <div className="grid gap-4">
      <ButtonVariantsAndSizes />
      <ButtonGroupPatterns />
    </div>
  );
}

export function FormsShowcase() {
  return (
    <div className="grid max-w-md gap-4">
      <ComposableInputs />
      <ChoiceControls />
    </div>
  );
}

const meta = { title: "Catalog/Controls and Forms", component: ButtonsShowcase } satisfies Meta<
  typeof ButtonsShowcase
>;
export default meta;

export const Buttons: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const submit = canvas.getByRole("button", { name: "Submit" });
    canvas.getByRole("button", { name: "Rounded" }).focus();
    await userEvent.tab();
    await expect(submit).toHaveFocus();
    await expect(getComputedStyle(submit).outlineStyle).toBe("solid");
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("status", { name: "Submission" })).toHaveTextContent("Submitted");
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Saving" })).toHaveFocus();
    await expect(
      within(canvas.getByRole("group", { name: "Deck actions" })).getByRole("group", { name: "Edit options" }),
    ).toBeVisible();
    const more = canvas.getByRole("button", { name: "More actions" });
    more.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(within(document.body).getByRole("menuitem", { name: "Duplicate" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(more).toHaveFocus());
  },
};

export const Forms: StoryObj = {
  render: () => <FormsShowcase />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByLabelText("Deck title");
    await userEvent.click(input);
    await userEvent.keyboard("{Enter}");
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByText("Title is required.")).toBeVisible();
    await userEvent.type(input, "Q4 Deck");
    await userEvent.keyboard("{Enter}");
    // The message fades out before it leaves the page.
    await waitFor(() => expect(canvas.queryByText("Title is required.")).not.toBeInTheDocument());
    await expect(canvas.getByRole("status", { name: "Saved title" })).toHaveTextContent("Q4 Deck");
    await expect(input).toHaveValue("Q4 Deck");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Allow downloads" }));
    await expect(canvas.getByRole("checkbox", { name: "Allow downloads" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.click(canvas.getByRole("switch", { name: "Live updates" }));
    await expect(canvas.getByRole("switch", { name: "Live updates" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(canvas.getByRole("radio", { name: "Live updates" }));
    await expect(canvas.getByRole("radio", { name: "Live updates" })).toHaveAttribute("aria-checked", "true");
    const alignStart = canvas.getByRole("button", { name: "Start" });
    await userEvent.click(alignStart);
    await expect(alignStart).toHaveAttribute("aria-pressed", "true");
    const otpFirst = canvas.getByLabelText("Verification code", { selector: "input" });
    await userEvent.type(otpFirst, "1234");
    await expect(otpFirst).toHaveValue("1");
    await userEvent.click(canvas.getByRole("combobox", { name: "Review stage" }));
    await waitFor(() => expect(within(document.body).getByRole("option", { name: "Published" })).toBeVisible());
    await userEvent.click(within(document.body).getByRole("option", { name: "Published" }));
    await expect(canvas.getByRole("combobox", { name: "Review stage" })).toHaveTextContent("Published");
  },
};
