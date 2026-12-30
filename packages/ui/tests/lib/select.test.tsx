// @vitest-environment jsdom
import { cleanup, configure, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectRoot,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../../index.ts";
import { installJsdomObservers } from "../../../../tests/fakes/jsdom-observers.ts";

afterEach(cleanup);
installJsdomObservers();
// jsdom cannot show a popover, so it reports the open list as hidden. It has no Web Animations either.
configure({ defaultHidden: true });
Object.defineProperty(Element.prototype, "animate", { value: () => ({ cancel() {}, pause() {} }) });

test("renders composable Select with group label, separator and check indicator", async () => {
  const user = userEvent.setup();
  render(
    <SelectRoot defaultValue="draft">
      <SelectTrigger aria-label="Stage" size="sm">
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Workflow</SelectLabel>
          <SelectItem value="draft">Draft</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value="done">Done</SelectItem>
      </SelectContent>
    </SelectRoot>,
  );
  const trigger = screen.getByRole("combobox", { name: "Stage" });
  expect(trigger.getAttribute("data-size")).toBe("sm");
  await user.click(trigger);
  const listbox = await screen.findByRole("listbox");
  expect(listbox.getAttribute("aria-label")).toBe("Stage");
  expect(within(listbox).getByText("Workflow").getAttribute("data-slot")).toBe("select-label");
  expect(listbox.querySelector('[data-slot="select-separator"]')?.tagName).toBe("DIV");
  const draft = within(listbox).getByRole("option", { name: "Draft" });
  expect(draft.getAttribute("data-slot")).toBe("select-item");
  expect(draft.querySelector("svg")).not.toBeNull();
});

/** A sheet, because jsdom cannot place a popover and so never moves focus into it. */
function StageSelect(props: Parameters<typeof SelectRoot<string>>[0]) {
  return (
    <SelectRoot presentation="sheet" {...props}>
      <SelectTrigger>
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="draft">Draft</SelectItem>
        <SelectItem value="review">In review</SelectItem>
        <SelectItem value="published">Published</SelectItem>
      </SelectContent>
    </SelectRoot>
  );
}

test("moves through the list with arrows, Home, End and typed letters, and chooses with Enter", async () => {
  const user = userEvent.setup();
  render(<StageSelect defaultValue="review" />);
  const trigger = screen.getByRole("combobox");
  await user.tab();
  await user.keyboard("{Enter}");
  const expectFocus = (name: string) =>
    waitFor(() => expect(document.activeElement).toBe(screen.getByRole("option", { name })));
  await expectFocus("In review");
  for (const [key, name] of Object.entries({ End: "Published", Home: "Draft", ArrowDown: "In review" })) {
    await user.keyboard(`{${key}}`);
    await expectFocus(name);
  }
  await user.keyboard("pu");
  await expectFocus("Published");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(trigger.textContent).toBe("Published");
});

test("selects by typing, and submits under its Field name once a required value is chosen", async () => {
  const user = userEvent.setup();
  render(
    <form aria-label="Deck">
      <Field name="stage">
        <StageSelect required />
      </Field>
      <Field disabled name="next">
        <StageSelect defaultValue="draft" />
      </Field>
    </form>,
  );
  const form = screen.getByRole<HTMLFormElement>("form");
  expect(form.checkValidity()).toBe(false);
  await user.tab();
  await user.keyboard("p");
  await waitFor(() => expect([...new FormData(form)]).toEqual([["stage", "published"]]));
  expect(form.checkValidity()).toBe(true);
});

test("a Field labels, describes and checks the select once focus leaves it", async () => {
  const user = userEvent.setup();
  const validate = vi.fn<(value: unknown) => string>(() => "Choose a later stage.");
  render(
    <Field validate={validate} validationMode="onBlur">
      <FieldLabel>Review stage</FieldLabel>
      <StageSelect defaultValue="review" />
      <FieldDescription>Guests see published decks.</FieldDescription>
      <FieldError />
    </Field>,
  );
  const trigger = screen.getByRole("combobox", { name: "Review stage" });
  await user.tab();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(document.activeElement?.textContent).toBe("In review"));
  expect(validate).not.toHaveBeenCalled();
  await user.keyboard("{Home}{Enter}");
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  await user.tab();
  await waitFor(() => expect(trigger.getAttribute("aria-invalid")).toBe("true"));
  expect(validate.mock.calls.map(([value]) => value)).toEqual(["draft"]);
  const describedBy = (trigger.getAttribute("aria-describedby") ?? "").split(" ");
  const description = describedBy.map((id) => document.getElementById(id)?.textContent).join(" ");
  expect(description).toBe("Guests see published decks. Choose a later stage.");
});
