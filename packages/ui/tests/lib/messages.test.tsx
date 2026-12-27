// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Attachment, Message, MessageScroller, Questionnaire, Trace } from "../../index.ts";
import { renderWithUiKit } from "../ui-kit.tsx";

afterEach(cleanup);

test("renders messages, attachments, trace and captures questionnaire selection", async () => {
  const user = userEvent.setup();
  let selected = "";
  renderWithUiKit(
    <div>
      <Attachment name="report.pdf" />
      <MessageScroller>
        <Message sender="AI" tone="ai">
          Outline ready.
        </Message>
      </MessageScroller>
      <Questionnaire onAnswer={(choice) => (selected = choice)} options={["Short", "Long"]} question="Length" />
      <Trace steps={[{ id: "s1", label: "Plan", status: "done" }]} />
    </div>,
  );
  await user.click(screen.getByRole("button", { name: "Short" }));
  expect(selected).toBe("Short");
  expect(screen.getByRole("log", { name: "Messages" }).textContent).toContain("Outline ready.");
});
