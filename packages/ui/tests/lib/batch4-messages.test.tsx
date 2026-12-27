// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Attachment, Message, Questionnaire, Trace } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders enriched Message, Attachment, Questionnaire and Trace props", async () => {
  const user = userEvent.setup();
  let removed = false;
  renderWithUiKit(
    <div>
      <Attachment name="notes.md" onRemove={() => (removed = true)} />
      <Message
        actions={<button type="button">Copy</button>}
        sender="AI"
        timestamp={new Date("2026-12-27T10:30:00Z")}
        tone="ai"
      >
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
  expect(screen.getByText("Dec 27, 2026, 10:30 AM").tagName).toBe("TIME");
  expect(screen.getByRole("button", { name: "Short" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Long" }).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText("120ms").textContent).toBe("120ms");
  expect(screen.getByText("Compiled cleanly").textContent).toBe("Compiled cleanly");
});
