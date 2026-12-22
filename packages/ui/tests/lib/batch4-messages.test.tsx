// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Attachment, Message, Questionnaire, Trace } from "../../index.ts";

afterEach(cleanup);

test("renders enriched Message, Attachment, Questionnaire and Trace props", async () => {
  const user = userEvent.setup();
  let removed = false;
  render(
    <div>
      <Attachment name="notes.md" onRemove={() => (removed = true)} />
      <Message actions={<button type="button">Copy</button>} sender="AI" timestamp="10:30" tone="ai">
        Ready.
      </Message>
      <Questionnaire
        description="Choose verbosity"
        onAnswer={() => {}}
        options={["Short", "Long"]}
        question="Length"
        selectedValue="Short"
      />
      <Trace steps={[{ id: "t1", label: "Build", status: "ok", durationMs: 120, details: "Compiled cleanly" }]} />
    </div>,
  );
  await user.click(screen.getByRole("button", { name: "Remove notes.md" }));
  expect(removed).toBe(true);
  expect(screen.getByText("10:30").tagName).toBe("TIME");
  expect(screen.getByRole("button", { name: "Short" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Long" }).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText("120ms").textContent).toBe("120ms");
  expect(screen.getByText("Compiled cleanly").textContent).toBe("Compiled cleanly");
});
