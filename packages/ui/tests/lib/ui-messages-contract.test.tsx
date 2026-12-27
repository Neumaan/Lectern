// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Attachment, Bubble, Message, MessageScroller, Questionnaire, Trace } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders Attachment without optional meta text", () => {
  renderWithUiKit(<Attachment name="report.pdf" />);
  const attachment = document.querySelector('[data-slot="attachment"]');
  expect(attachment?.className).toBe(
    "inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-foreground",
  );
  expect(attachment?.textContent).toBe("report.pdf");
  expect(attachment?.querySelectorAll("span")).toHaveLength(1);
  expect(attachment?.querySelector("svg")?.getAttribute("class")).toContain("size-4 text-muted-foreground");
});

test("renders Attachment with optional meta text", () => {
  renderWithUiKit(<Attachment meta="1.2 MB" name="slides.pptx" />);
  const attachment = document.querySelector('[data-slot="attachment"]');
  expect(attachment?.textContent).toBe("slides.pptx1.2 MB");
  expect(attachment?.querySelectorAll("span")).toHaveLength(2);
  expect(attachment?.querySelector(".text-xs")?.className).toBe("text-xs text-muted-foreground");
  expect(attachment?.querySelector(".font-medium")?.textContent).toBe("slides.pptx");
});

test("renders Bubble owner, ai and guest tones with base and tone classes", () => {
  renderWithUiKit(
    <div>
      <Bubble>Owner default</Bubble>
      <Bubble tone="ai">AI bubble</Bubble>
      <Bubble tone="guest">Guest bubble</Bubble>
    </div>,
  );
  const bubbles = document.querySelectorAll('[data-slot="bubble"]');
  expect(bubbles[0]?.className).toBe(
    "rounded-lg border px-3.5 py-2.5 text-sm bg-surface-elevated border-border text-foreground",
  );
  expect(bubbles[1]?.className).toBe(
    "rounded-lg border px-3.5 py-2.5 text-sm bg-author-ai-soft border-author-ai-edge text-foreground",
  );
  expect(bubbles[2]?.className).toBe(
    "rounded-lg border px-3.5 py-2.5 text-sm bg-author-guest-soft border-author-guest text-foreground",
  );
});

test("renders Message sender labels, aria labels and Bubble tones", () => {
  renderWithUiKit(
    <div>
      <Message sender="Ada">Owner message</Message>
      <Message sender="AI" tone="ai">
        AI reply
      </Message>
      <Message sender="Guest" tone="guest">
        Guest note
      </Message>
    </div>,
  );
  const owner = screen.getByRole("article", { name: "Message from Ada" });
  expect(owner.getAttribute("data-slot")).toBe("message");
  expect(owner.className).toBe("grid gap-1");
  expect(owner.querySelector("span")?.className).toBe("text-xs font-medium text-muted-foreground");
  expect(owner.querySelector("span")?.textContent).toBe("Ada");
  expect(owner.querySelector('[data-slot="bubble"]')?.className).toBe(
    "rounded-lg border px-3.5 py-2.5 text-sm bg-surface-elevated border-border text-foreground",
  );
  expect(
    screen.getByRole("article", { name: "Message from AI" }).querySelector('[data-slot="bubble"]')?.className,
  ).toContain("bg-author-ai-soft border-author-ai-edge");
  expect(
    screen.getByRole("article", { name: "Message from Guest" }).querySelector('[data-slot="bubble"]')?.className,
  ).toContain("bg-author-guest-soft border-author-guest");
});

test("renders MessageScroller with log role, class and children", () => {
  renderWithUiKit(
    <MessageScroller className="extra-scroller">
      <div>Message child</div>
    </MessageScroller>,
  );
  const log = screen.getByRole("log", { name: "Messages" });
  expect(log.getAttribute("data-slot")).toBe("message-scroller");
  expect(log.className).toContain(
    "flex max-h-80 flex-col gap-3 overflow-y-auto rounded-md border border-border bg-background p-3",
  );
  expect(log.className).toContain("extra-scroller");
  expect(log.textContent).toBe("Message child");
});

test("renders Questionnaire options, invokes onAnswer and Trace steps", () => {
  const answers: string[] = [];
  renderWithUiKit(
    <div>
      <Questionnaire onAnswer={(choice) => answers.push(choice)} options={["Short", "Long"]} question="Length" />
      <Trace steps={[{ id: "one", label: "Plan", status: "done" }]} />
    </div>,
  );
  const questionnaire = document.querySelector('[data-slot="questionnaire"]');
  expect(questionnaire?.className).toBe("grid gap-2 rounded-md border border-border bg-surface-elevated p-4");
  expect(questionnaire?.querySelector("legend")?.className).toBe("text-sm font-medium text-foreground");
  expect(questionnaire?.querySelector("legend")?.textContent).toBe("Length");
  fireEvent.click(screen.getByRole("button", { name: "Long" }));
  expect(answers).toEqual(["Long"]);
  const trace = screen.getByRole("list", { name: "Trace" });
  expect(trace.getAttribute("data-slot")).toBe("trace");
  expect(trace.className).toBe("grid gap-1.5 rounded-md border border-border bg-surface p-3 text-sm");
  expect(trace.querySelectorAll("li")).toHaveLength(1);
  expect(trace.querySelector("li")?.className).toBe("flex items-center justify-between gap-2");
  expect(trace.querySelector(".text-foreground")?.textContent).toBe("Plan");
  expect(trace.querySelector(".tabular-nums")?.textContent).toBe("done");
});
